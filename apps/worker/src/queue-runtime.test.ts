// Integration tests for PersonaMemory v10 Redis/BullMQ outbox and worker runtime foundation.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { UnrecoverableError, type Job } from "bullmq";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  queueTaskSchema,
  type QueueTask
} from "@persona-memory/contracts/queue";
import {
  AgentChatTranscriptImportRepository,
  PersonaChatReadRepository,
  PersonaChatTraceRepository,
  PersonaChatTraceRepositoryError,
  ProfileBuildRepository,
  RoleRepository,
  SourceImportRepository,
  WorkerHeartbeatRepository
} from "@persona-memory/db";
import {
  PersonaChatOrchestrator,
  type PersonaChatFinalReplyProvider,
  type PersonaChatLangChainModel
} from "@persona-memory/deepagent-runtime";
import { handleAgentChatTranscriptImportTask } from "./agent-chat-transcript-import-handler";
import { BullMqTaskClient } from "./bullmq-task-client";
import { handleChatResponseTask } from "./chat-response-handler";
import {
  assertLangChainTracingDisabled,
  loadPersonaChatRuntime,
  loadPositiveIntEnv,
  loadProfileBuildRuntime,
  loadWorkerMaxQueuedJobs,
  loadWorkerQueueConcurrency
} from "./dev-worker";
import { startWorkerHeartbeat } from "./worker-heartbeat";
import { loadRedisRuntimeConfig } from "./redis-config";
import { buildDeterministicJobId, buildQueueTaskIdempotencyKey } from "./queue-registry";
import { QueueOutboxRepository } from "./outbox-repository";
import { publishPendingOutbox } from "./outbox-publisher";
import { collectWorkerReadiness } from "./readiness";
import { WorkerRunRepository, runWithWorkerRunLog } from "./worker-run-repository";
import { createQueueWorker, exhaustionFailureCode, handleWorkerJobFailure, wrapWorkerErrorForRetry, type JobExhaustionInput } from "./worker-runtime";
import { handleProfileBuildTask } from "./profile-build-handler";
import { runProfileSectionExtraction } from "./profile-section-extraction-service";
import { loadTextProviderConfig, type ProfileExtractionProvider, type ProfileExtractionProviderResponse } from "./profile-extraction-provider";
import { WorkerFinalValidationError, WorkerProviderError } from "./errors";
import { PersonaChatReplyProviderError } from "./persona-chat-reply-provider";

const testRunId = randomUUID().replaceAll("-", "_");
const testSchema = `persona_worker_${testRunId}`;
const redisConfig = loadRedisRuntimeConfig(loadEnvLocalForTests(), { envName: `test_${testRunId}` });
const databaseUrl = loadEnvLocalForTests().DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const pool = new Pool({
  connectionString: databaseUrl,
  options: `-c search_path=${testSchema}`
});

// Loads root .env.local values for integration tests without printing them.
function loadEnvLocalForTests(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env };
  const candidatePaths = [join(process.cwd(), ".env.local"), join(process.cwd(), "../../.env.local")];
  const envPath = candidatePaths.find((candidatePath) => existsSync(candidatePath));

  if (envPath === undefined) {
    return env;
  }

  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#") || !trimmed.includes("=")) {
      continue;
    }

    const [key, ...valueParts] = trimmed.split("=");
    if (key !== undefined && env[key] === undefined) {
      env[key] = valueParts.join("=").replace(/^['"]|['"]$/g, "");
    }
  }

  return env;
}

// Creates a representative queue task for deterministic Redis tests.
function profileBuildTask(profileBuildRunId = "run_test"): QueueTask {
  return {
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId
    }
  };
}

function chatResponseTask(userMessageId = "message_test"): QueueTask {
  return {
    queueName: "chat-response",
    jobName: "generate_persona_chat_reply",
    payload: {
      workspaceId: "workspace_test",
      sessionId: "session_test",
      userMessageId
    }
  };
}

test("loads text provider config with optional timeout override", () => {
  const config = loadTextProviderConfig({
    TEXT_BASE_URL: "https://provider.example/api/v3/responses",
    TEXT_ENDPOINT_ID: "endpoint_profile",
    TEXT_API_KEY: "secret",
    TEXT_TIMEOUT_MS: "240000"
  });

  expect(config).toMatchObject({
    baseUrl: "https://provider.example/api/v3",
    endpointId: "endpoint_profile",
    timeoutMs: 240000
  });
});

test("persona chat worker runtime defaults to langchain and keeps fixed kill switch", () => {
  expect(loadPersonaChatRuntime({})).toBe("langchain");
  expect(loadPersonaChatRuntime({ PERSONA_CHAT_RUNTIME: "fixed" })).toBe("fixed");
  expect(loadPersonaChatRuntime({ PERSONA_CHAT_RUNTIME: "langchain" })).toBe("langchain");
  expect(() => loadPersonaChatRuntime({ PERSONA_CHAT_RUNTIME: "other" })).toThrow(/Invalid PERSONA_CHAT_RUNTIME/);
  expect(() => assertLangChainTracingDisabled({ LANGCHAIN_TRACING_V2: "true" })).toThrow(/must be unset/);
});

test("profile build runtime defaults to fixed until the B5 kill criterion passes", () => {
  expect(loadProfileBuildRuntime({})).toBe("fixed");
  expect(loadProfileBuildRuntime({ PROFILE_BUILD_RUNTIME: "fixed" })).toBe("fixed");
  expect(loadProfileBuildRuntime({ PROFILE_BUILD_RUNTIME: "langchain" })).toBe("langchain");
  expect(() => loadProfileBuildRuntime({ PROFILE_BUILD_RUNTIME: "agentic" })).toThrow(/Invalid PROFILE_BUILD_RUNTIME/);
});

test("positive integer env loader defaults, parses, and rejects invalid heartbeat/lease timings", () => {
  expect(loadPositiveIntEnv({}, "WORKER_HEARTBEAT_INTERVAL_MS", 15_000)).toBe(15_000);
  expect(loadPositiveIntEnv({ WORKER_HEARTBEAT_INTERVAL_MS: "" }, "WORKER_HEARTBEAT_INTERVAL_MS", 15_000)).toBe(15_000);
  expect(loadPositiveIntEnv({ WORKER_RUN_LEASE_TTL_MS: "240000" }, "WORKER_RUN_LEASE_TTL_MS", 180_000)).toBe(240_000);
  expect(() => loadPositiveIntEnv({ WORKER_RUN_LEASE_RENEW_MS: "0" }, "WORKER_RUN_LEASE_RENEW_MS", 30_000)).toThrow(
    /Invalid WORKER_RUN_LEASE_RENEW_MS/
  );
  expect(() => loadPositiveIntEnv({ WORKER_RUN_LEASE_RENEW_MS: "-5" }, "WORKER_RUN_LEASE_RENEW_MS", 30_000)).toThrow(
    /Invalid WORKER_RUN_LEASE_RENEW_MS/
  );
  expect(() => loadPositiveIntEnv({ WORKER_HEARTBEAT_INTERVAL_MS: "12.5" }, "WORKER_HEARTBEAT_INTERVAL_MS", 15_000)).toThrow(
    /Invalid WORKER_HEARTBEAT_INTERVAL_MS/
  );
  expect(() => loadPositiveIntEnv({ WORKER_HEARTBEAT_INTERVAL_MS: "abc" }, "WORKER_HEARTBEAT_INTERVAL_MS", 15_000)).toThrow(
    /Invalid WORKER_HEARTBEAT_INTERVAL_MS/
  );
});

test("worker queue concurrency env loader defaults to 1, parses, and rejects invalid values", () => {
  expect(loadWorkerQueueConcurrency({})).toBe(1);
  expect(loadWorkerQueueConcurrency({ WORKER_QUEUE_CONCURRENCY: "" })).toBe(1);
  expect(loadWorkerQueueConcurrency({ WORKER_QUEUE_CONCURRENCY: "4" })).toBe(4);
  expect(() => loadWorkerQueueConcurrency({ WORKER_QUEUE_CONCURRENCY: "0" })).toThrow(/Invalid WORKER_QUEUE_CONCURRENCY/);
  expect(() => loadWorkerQueueConcurrency({ WORKER_QUEUE_CONCURRENCY: "2.5" })).toThrow(/Invalid WORKER_QUEUE_CONCURRENCY/);
});

test("worker max queued jobs env loader defaults to 0 (unlimited), parses, and rejects invalid values", () => {
  expect(loadWorkerMaxQueuedJobs({})).toBe(0);
  expect(loadWorkerMaxQueuedJobs({ WORKER_MAX_QUEUED_JOBS: "" })).toBe(0);
  expect(loadWorkerMaxQueuedJobs({ WORKER_MAX_QUEUED_JOBS: "0" })).toBe(0);
  expect(loadWorkerMaxQueuedJobs({ WORKER_MAX_QUEUED_JOBS: "50" })).toBe(50);
  expect(() => loadWorkerMaxQueuedJobs({ WORKER_MAX_QUEUED_JOBS: "-1" })).toThrow(/Invalid WORKER_MAX_QUEUED_JOBS/);
  expect(() => loadWorkerMaxQueuedJobs({ WORKER_MAX_QUEUED_JOBS: "1.5" })).toThrow(/Invalid WORKER_MAX_QUEUED_JOBS/);
});

// Resolves the Task 3 migration SQL from repo root or package-local test cwd.
function getMigrationPath(): string {
  const rootPath = join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
  if (existsSync(rootPath)) {
    return rootPath;
  }

  return join(process.cwd(), "../../packages/db/migrations/0000_persona_memory_v10.sql");
}

// Applies the current DB migration into an isolated Postgres schema for worker tests.
beforeAll(async () => {
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA ${testSchema}`);
    await client.query(`SET search_path TO ${testSchema}`);
    await client.query(readFileSync(getMigrationPath(), "utf8"));
    await client.query("CREATE TABLE worker_test_side_effects (job_id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())");
    await client.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [
      "workspace_test",
      "Worker Test Workspace"
    ]);
  } finally {
    client.release();
  }
});

// Cleans Redis queues and isolated Postgres schema after worker tests.
afterAll(async () => {
  const client = new BullMqTaskClient(redisConfig);
  await client.obliterateAllQueues();
  await client.close();
  await pool.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await pool.end();
});

test("queue contracts parse task payloads and reject invalid payloads", () => {
  expect(queueTaskSchema.parse(profileBuildTask()).jobName).toBe("start_profile_build");
  expect(
    queueTaskSchema.parse({
      queueName: "profile-extraction",
      jobName: "extract_profile_patch",
      payload: {
        workspaceId: "workspace_test",
        profileBuildRunId: "profile_build_run_test",
        targetRoleId: "role_target",
        section: "dialogue_style",
        chunkRef: "source:all",
        chunkHash: "chunk_hash_test"
      }
    }).jobName
  ).toBe("extract_profile_patch");
  expect(
    queueTaskSchema.parse({
      queueName: "chat-transcript-import",
      jobName: "import_agent_chat_transcript",
      payload: {
        workspaceId: "workspace_test",
        sessionId: "session_test",
        sourceDocumentId: "source_chat_test",
        allowedUpdateOwnerRoleId: "role_user",
        policyVersion: "policy.v1",
        promptVersion: "prompt.v1"
      }
    }).jobName
  ).toBe("import_agent_chat_transcript");
  expect(() =>
    queueTaskSchema.parse({
      queueName: "profile-build",
      jobName: "start_profile_build",
      payload: { workspaceId: "workspace_test" }
    })
  ).toThrow();
});

test("chat-response handler parses payload and delegates to orchestrator", async () => {
  const orchestrator = {
    generateReply: async (input: { workspaceId: string; sessionId: string; userMessageId: string }) => ({
      status: "completed" as const,
      ...input
    })
  };
  const result = await handleChatResponseTask({
    orchestrator,
    task: {
      queueName: "chat-response",
      jobName: "generate_persona_chat_reply",
      payload: {
        workspaceId: "workspace_test",
        sessionId: "session_test",
        userMessageId: "message_test"
      }
    }
  });

  expect(result).toEqual({
    status: "completed",
    workspaceId: "workspace_test",
    sessionId: "session_test",
    userMessageId: "message_test"
  });
});

test("chat-response handler classifies provider and durable validation failures", async () => {
  await expect(
    handleChatResponseTask({
      orchestrator: {
        async generateReply() {
          throw new PersonaChatReplyProviderError("Provider timed out.", true);
        }
      },
      task: {
        queueName: "chat-response",
        jobName: "generate_persona_chat_reply",
        payload: { workspaceId: "workspace_test", sessionId: "session_test", userMessageId: "message_test" }
      }
    })
  ).rejects.toBeInstanceOf(WorkerProviderError);

  await expect(
    handleChatResponseTask({
      orchestrator: {
        async generateReply() {
          throw new PersonaChatTraceRepositoryError("CHAT_SESSION_NOT_FOUND", "Missing chat session.");
        }
      },
      task: {
        queueName: "chat-response",
        jobName: "generate_persona_chat_reply",
        payload: { workspaceId: "workspace_test", sessionId: "session_test", userMessageId: "message_test" }
      }
    })
  ).rejects.toBeInstanceOf(WorkerFinalValidationError);
});

test("typed task client enqueues deterministic BullMQ jobs", async () => {
  const task = profileBuildTask("run_deterministic");
  const client = new BullMqTaskClient(redisConfig);
  await client.obliterateAllQueues();

  try {
    const first = await client.enqueue(task);
    const second = await client.enqueue(task);

    expect(first.jobId).toBe(second.jobId);
    expect(first.jobId).toBe(buildDeterministicJobId(task));
    expect(buildQueueTaskIdempotencyKey(task)).toBe("profile-build:run_deterministic");

    const depth = await client.getQueueDepth("profile-build");
    expect(depth.waiting + depth.delayed + depth.active).toBe(1);
  } finally {
    await client.close();
  }
});

test("outbox publisher replays pending rows and does not duplicate sent jobs", async () => {
  const task = profileBuildTask("run_outbox");
  const repository = new QueueOutboxRepository(pool);
  const client = new BullMqTaskClient(redisConfig);
  await client.obliterateAllQueues();

  try {
    const outboxId = `outbox_${randomUUID()}`;
    await repository.enqueueInTransaction({
      id: outboxId,
      workspaceId: "workspace_test",
      task,
      jobId: buildDeterministicJobId(task)
    });

    const first = await publishPendingOutbox({ repository, taskClient: client, batchSize: 5 });
    const second = await publishPendingOutbox({ repository, taskClient: client, batchSize: 5 });
    const row = await repository.getById(outboxId);
    const depth = await client.getQueueDepth("profile-build");

    expect(first.published).toBe(1);
    expect(second.published).toBe(0);
    expect(row?.status).toBe("sent");
    expect(row?.attemptCount).toBe(1);
    expect(depth.waiting + depth.delayed + depth.active).toBe(1);
  } finally {
    await client.close();
  }
});

test("queue worker applies the configured BullMQ concurrency (094 WORKER_QUEUE_CONCURRENCY)", async () => {
  const workerRunRepository = new WorkerRunRepository(pool);
  const worker = createQueueWorker({
    config: redisConfig,
    queueName: "profile-build",
    workerRunRepository,
    concurrency: 4,
    handler: async () => {}
  });

  try {
    // The injected concurrency reaches the BullMQ WorkerOptions instead of the implicit default of 1.
    expect(worker.opts.concurrency).toBe(4);
  } finally {
    await worker.close();
  }
});

test("outbox publisher applies WORKER_MAX_QUEUED_JOBS backpressure without losing jobs (094 slice 1)", async () => {
  const repository = new QueueOutboxRepository(pool);
  const client = new BullMqTaskClient(redisConfig);
  await client.obliterateAllQueues();

  try {
    const taskA = profileBuildTask("run_backpressure_a");
    const taskB = profileBuildTask("run_backpressure_b");
    const idA = `outbox_${randomUUID()}`;
    const idB = `outbox_${randomUUID()}`;
    await repository.enqueueInTransaction({ id: idA, workspaceId: "workspace_test", task: taskA, jobId: buildDeterministicJobId(taskA) });
    await repository.enqueueInTransaction({ id: idB, workspaceId: "workspace_test", task: taskB, jobId: buildDeterministicJobId(taskB) });

    // Cap the profile-build backlog at 1: the first row publishes, the second is skipped (queue at cap).
    const before = Date.now();
    const result = await publishPendingOutbox({
      repository,
      taskClient: client,
      batchSize: 5,
      maxQueuedJobs: 1,
      backpressureRequeueDelayMs: 60_000
    });
    const rowA = await repository.getById(idA);
    const rowB = await repository.getById(idB);
    const depth = await client.getQueueDepth("profile-build");

    expect(result.claimed).toBe(2);
    expect(result.published).toBe(1);
    expect(result.skippedBackpressure).toBe(1);
    // The skipped row is left publishable (re-claimed next poll), never dropped or marked failed.
    expect([rowA?.status, rowB?.status].sort()).toEqual(["pending", "sent"]);
    // The claim's attempt_count increment is undone so a backpressure skip is not counted as an attempt.
    const pendingRow = rowA?.status === "pending" ? rowA : rowB;
    expect(pendingRow?.attemptCount).toBe(0);
    // The skip pushes next_attempt_at into the future so the row yields its FIFO claim slot this window
    // instead of being immediately re-claimed (head-of-line blocking younger rows of other queues).
    expect(pendingRow?.nextAttemptAt).toBeInstanceOf(Date);
    expect(pendingRow?.nextAttemptAt?.getTime() ?? 0).toBeGreaterThan(before);
    expect(depth.waiting + depth.delayed).toBe(1);
  } finally {
    await client.close();
  }
});

test("outbox backpressure delay lets younger rows of healthy queues past a saturated queue's older rows (094 fix)", async () => {
  const repository = new QueueOutboxRepository(pool);
  const client = new BullMqTaskClient(redisConfig);
  await client.obliterateAllQueues();

  try {
    // Saturate profile-build so every profile-build outbox row is backpressure-skipped this round.
    await client.enqueue(profileBuildTask("run_starvation_saturate"));

    // Two OLD profile-build rows (saturated queue) and one YOUNG chat-response row (healthy queue).
    const oldTaskA = profileBuildTask("run_starvation_old_a");
    const oldTaskB = profileBuildTask("run_starvation_old_b");
    const youngTask = chatResponseTask("message_starvation_young");
    const oldIdA = `outbox_${randomUUID()}`;
    const oldIdB = `outbox_${randomUUID()}`;
    const youngId = `outbox_${randomUUID()}`;
    await repository.enqueueInTransaction({ id: oldIdA, workspaceId: "workspace_test", task: oldTaskA, jobId: buildDeterministicJobId(oldTaskA) });
    await repository.enqueueInTransaction({ id: oldIdB, workspaceId: "workspace_test", task: oldTaskB, jobId: buildDeterministicJobId(oldTaskB) });
    await repository.enqueueInTransaction({ id: youngId, workspaceId: "workspace_test", task: youngTask, jobId: buildDeterministicJobId(youngTask) });
    // Force the global FIFO order: the two profile-build rows are strictly older than the chat-response row.
    await pool.query("UPDATE queue_outbox SET created_at = now() - interval '10 seconds' WHERE id = $1", [oldIdA]);
    await pool.query("UPDATE queue_outbox SET created_at = now() - interval '9 seconds' WHERE id = $1", [oldIdB]);
    await pool.query("UPDATE queue_outbox SET created_at = now() - interval '1 second' WHERE id = $1", [youngId]);

    // batchSize (2) < total rows (3): the first FIFO batch is entirely the saturated queue's old rows.
    const publishArgs = { repository, taskClient: client, batchSize: 2, maxQueuedJobs: 1, backpressureRequeueDelayMs: 60_000 } as const;

    // Round 1: the two old profile-build rows fill the batch and are all skipped; the young row is not reached.
    const round1 = await publishPendingOutbox(publishArgs);
    expect(round1.claimed).toBe(2);
    expect(round1.published).toBe(0);
    expect(round1.skippedBackpressure).toBe(2);
    expect((await repository.getById(youngId))?.status).toBe("pending");

    // Round 2: the skipped old rows are delayed out of the claim window, so the young chat-response row
    // finally gets claimed and published. On the pre-fix behavior (next_attempt_at = NULL) the old rows
    // would be re-claimed and skipped again here, starving the young row forever.
    const round2 = await publishPendingOutbox(publishArgs);
    expect(round2.claimed).toBe(1);
    expect(round2.published).toBe(1);
    expect(round2.skippedBackpressure).toBe(0);
    expect((await repository.getById(youngId))?.status).toBe("sent");
    expect((await repository.getById(oldIdA))?.status).toBe("pending");
    expect((await repository.getById(oldIdB))?.status).toBe("pending");
    const chatDepth = await client.getQueueDepth("chat-response");
    expect(chatDepth.waiting + chatDepth.delayed).toBe(1);
  } finally {
    // Drain the real jobs this test published so a later chat-response worker (exhaustion tests) does not
    // consume the leftover young reply job and record a spurious extra exhaustion.
    await client.obliterateAllQueues();
    await client.close();
  }
});

test("worker run wrapper records attempts and skips duplicate execution", async () => {
  const repository = new WorkerRunRepository(pool);
  const jobId = `job_${createHash("sha256").update(randomUUID()).digest("hex")}`;

  const first = await runWithWorkerRunLog(
    repository,
    {
      workspaceId: "workspace_test",
      queueName: "profile-build",
      jobId,
      workerName: "profile-build-worker",
      attemptNumber: 1
    },
    async () => {
      await pool.query("INSERT INTO worker_test_side_effects (job_id) VALUES ($1)", [jobId]);
    }
  );
  const second = await runWithWorkerRunLog(
    repository,
    {
      workspaceId: "workspace_test",
      queueName: "profile-build",
      jobId,
      workerName: "profile-build-worker",
      attemptNumber: 1
    },
    async () => {
      await pool.query("INSERT INTO worker_test_side_effects (job_id) VALUES ($1)", [`${jobId}_duplicate`]);
    }
  );
  const sideEffects = await pool.query<{ count: string }>("SELECT count(*) FROM worker_test_side_effects WHERE job_id LIKE $1", [
    `${jobId}%`
  ]);
  const runs = await repository.listByJobId(jobId);

  expect(first.status).toBe("executed");
  expect(second.status).toBe("duplicate_skipped");
  expect(sideEffects.rows[0]?.count).toBe("1");
  expect(runs).toHaveLength(1);
  expect(runs[0]?.status).toBe("succeeded");
});

test("profile build handler orchestrates extraction verification merge version retention and trace idempotently", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  const provider = providerReturningAcceptedSignal(started.run.id);
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id
    }
  });

  const first = await handleProfileBuildTask({ repository: profileBuildRepository, provider, task });
  const second = await handleProfileBuildTask({ repository: profileBuildRepository, provider, task });
  const toolCallCount = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM workflow_tool_calls WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  const runStatus = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);
  const mergeStep = await pool.query<{ status: string; output_summary: Record<string, unknown> }>(
    "SELECT status, output_summary FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'merge_profile_patch'",
    [started.run.id]
  );
  const finalSteps = await pool.query<{ step_name: string; status: string }>(
    `SELECT step_name, status
       FROM profile_build_steps
      WHERE profile_build_run_id = $1
        AND step_name = ANY($2::text[])
      ORDER BY step_name ASC`,
    [started.run.id, ["merge_profile_patch", "save_persona_version", "retention_cleanup", "write_trace"]]
  );
  const memoryCounts = await countWorkerProductMemoryRows(started.run.id);
  const retainedMessages = await pool.query<{ text: string }>(
    `SELECT text
       FROM canonical_conversation_messages
      WHERE source_document_id = $1
      ORDER BY order_index ASC`,
    [started.run.sourceDocumentIds[0]]
  );

  const sectionSteps = await pool.query<{ step_name: string; status: string }>(
    `SELECT step_name, status
       FROM profile_build_steps
      WHERE profile_build_run_id = $1
        AND step_name LIKE 'extract_profile_patch:%'
      ORDER BY step_name ASC`,
    [started.run.id]
  );
  const runSummary = await pool.query<{ result_summary: Record<string, unknown> }>(
    "SELECT result_summary FROM profile_build_runs WHERE id = $1",
    [started.run.id]
  );

  expect(first.started.run.status).toBe("running");
  expect(first.extraction?.sectionStatuses).toEqual({
    role_profile: "empty_no_evidence",
    dialogue_style: "extracted",
    decision_action: "empty_no_evidence",
    relationship_memory: "empty_no_evidence",
    topic_memory: "empty_no_evidence"
  });
  expect(first.merge?.mergeResults[0]).toMatchObject({ changedSections: ["dialogue_style"], completedNoDelta: false });
  expect(second.started.run.status).toBe("completed");
  // task 086 terminal-skip: the second delivery of an already-completed run is short-circuited by the
  // markProfileBuildStarted terminal guard (supersedes the old trace_already_finalized replay label).
  expect(second.skippedReason).toBe("run_already_terminal");
  // One structured call per section; the second delivery replays with zero provider calls.
  expect(provider.callCount()).toBe(5);
  // 9 skeleton toolcalls + 5 appended per-section emit toolcalls.
  expect(toolCallCount.rows[0]?.count).toBe(14);
  expect(sectionSteps.rows).toHaveLength(5);
  expect(sectionSteps.rows.every((row) => row.status === "succeeded")).toBe(true);
  expect(runSummary.rows[0]?.result_summary).toMatchObject({
    sectionStatuses: expect.objectContaining({ dialogue_style: "extracted" })
  });
  expect(runStatus.rows[0]?.status).toBe("completed");
  // Redelivery must not downgrade terminal skeleton toolcalls back to queued (B4 review finding):
  // the second delivery re-ran markProfileBuildStarted after write_trace succeeded.
  const skeletonToolCalls = await pool.query<{ tool_name: string; status: string }>(
    `SELECT tool_name, status FROM workflow_tool_calls
      WHERE profile_build_run_id = $1 AND tool_name = ANY($2::text[])
      ORDER BY tool_name ASC`,
    [started.run.id, ["merge_profile_patch", "retention_cleanup", "save_persona_version", "write_trace"]]
  );
  expect(skeletonToolCalls.rows).toEqual([
    { tool_name: "merge_profile_patch", status: "succeeded" },
    { tool_name: "retention_cleanup", status: "succeeded" },
    { tool_name: "save_persona_version", status: "succeeded" },
    { tool_name: "write_trace", status: "succeeded" }
  ]);
  expect(mergeStep.rows[0]).toMatchObject({
    status: "succeeded",
    output_summary: expect.objectContaining({ changedSections: ["dialogue_style"] })
  });
  expect(finalSteps.rows).toEqual([
    { step_name: "merge_profile_patch", status: "succeeded" },
    { step_name: "retention_cleanup", status: "succeeded" },
    { step_name: "save_persona_version", status: "succeeded" },
    { step_name: "write_trace", status: "succeeded" }
  ]);
  expect(memoryCounts).toMatchObject({
    evidenceRefs: 1,
    observationRecords: 1,
    personaDocuments: 1,
    personaVersionCommits: 1,
    personaHeads: 1
  });
  expect(retainedMessages.rows.map((row) => row.text)).toEqual([
    "[discarded after successful merge]",
    "[discarded after successful merge]",
    "[discarded after successful merge]"
  ]);
});

test("profile build handler completes no delta without saving a persona version when all candidates are rejected", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  const provider = providerReturningRejectedSignal(started.run.id);
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id
    }
  });

  const result = await handleProfileBuildTask({ repository: profileBuildRepository, provider, task });
  const runStatus = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);
  const saveStep = await pool.query<{ status: string; output_summary: Record<string, unknown> }>(
    "SELECT status, output_summary FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'save_persona_version'",
    [started.run.id]
  );
  const memoryCounts = await countWorkerProductMemoryRows(started.run.id);

  expect(result.merge?.mergeResults[0]).toMatchObject({ completedNoDelta: true, changedSections: [] });
  expect(provider.callCount()).toBe(5);
  expect(runStatus.rows[0]?.status).toBe("completed_no_delta");
  expect(saveStep.rows[0]).toMatchObject({
    status: "skipped",
    output_summary: expect.objectContaining({ reason: "no_valid_delta" })
  });
  expect(memoryCounts).toEqual({
    evidenceRefs: 0,
    observationRecords: 1,
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0
  });
});

test("multi-source extraction qualifies message ids and verification accepts echoed references", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyTwoSourceProfileBuildRun();
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const provider = sectionProviderFake(started.run.id, {
    // External provider boundary fake asserting qualified ids and echoing one second-source reference.
    role_profile: (request) => {
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string; text: string }>;
      expect(messages.length).toBe(6);
      for (const message of messages) {
        expect(message.messageId).toMatch(/^src[12]:/u);
      }
      expect(new Set(messages.map((message) => message.messageId)).size).toBe(messages.length);
      const secondSourceMessage = messages.find((message) => message.messageId.startsWith("src2:"));
      const targetRoleId = targetRoles[0]?.id;
      if (secondSourceMessage === undefined || targetRoleId === undefined) {
        throw new Error("Expected a src2-qualified message and a target role in extraction input.");
      }

      return sectionEmitResponse("role_profile", {
        signals: [
          {
            targetRoleHint: targetRoleId,
            observations: [
              {
                claim: "Target states a second-source fact.",
                evidencePointers: [{ messageId: secondSourceMessage.messageId, quote: secondSourceMessage.text }]
              }
            ]
          }
        ]
      });
    }
  });
  const extraction = await runProfileSectionExtraction({
    repository: profileBuildRepository,
    provider,
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });

  const roleOutcome = extraction.outcomes.find((outcome) => outcome.section === "role_profile");
  expect(roleOutcome).toMatchObject({ sectionStatus: "extracted", acceptedCount: 1, rejectedCount: 0 });
  const acceptedRows = await pool.query<{ validation_status: string }>(
    "SELECT validation_status FROM observation_records WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  // The raw column stores 'validated'; the contracts read model maps it to validationStatus 'accepted'.
  expect(acceptedRows.rows.map((row) => row.validation_status)).toEqual(["validated"]);
});

test("per-section extraction records five parsed section traces and no-evidence emits write no memory", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  // Every section takes the empty exit: extraction stays trace-only (no product memory rows).
  const provider = sectionProviderFake(started.run.id, {});
  const result = await runProfileSectionExtraction({
    repository: profileBuildRepository,
    provider,
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const traceRows = await pool.query<{ parse_status: string; redacted_request: Record<string, unknown> }>(
    "SELECT parse_status, redacted_request FROM provider_traces WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  const sectionSteps = await pool.query<{ step_name: string; status: string; output_summary: Record<string, unknown> }>(
    `SELECT step_name, status, output_summary
       FROM profile_build_steps
      WHERE profile_build_run_id = $1
        AND step_name LIKE 'extract_profile_patch:%'
      ORDER BY step_name ASC`,
    [started.run.id]
  );
  const memoryCounts = await countWorkerProductMemoryRows(started.run.id);

  expect(Object.values(result.sectionStatuses)).toEqual([
    "empty_no_evidence",
    "empty_no_evidence",
    "empty_no_evidence",
    "empty_no_evidence",
    "empty_no_evidence"
  ]);
  expect(traceRows.rows).toHaveLength(5);
  expect(traceRows.rows.every((row) => row.parse_status === "parsed")).toBe(true);
  expect(new Set(traceRows.rows.map((row) => String(row.redacted_request.section)))).toEqual(
    new Set(["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"])
  );
  expect(sectionSteps.rows).toHaveLength(5);
  for (const row of sectionSteps.rows) {
    expect(row.status).toBe("succeeded");
    // The explicit no-evidence reasoning is logged into the step summary (Preview tooltip data基础).
    expect(String(row.output_summary.noEvidenceReason ?? "")).not.toHaveLength(0);
  }
  expect(memoryCounts).toEqual({
    evidenceRefs: 0,
    observationRecords: 0,
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0
  });
});

test("core section schema failure retries once in-delivery then fails the run terminally", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const provider = sectionProviderFake(started.run.id, {
    // role_profile keeps emitting a contract-invalid body across both bounded attempts.
    role_profile: (request, attempt) => {
      void request;
      void attempt;
      return sectionEmitResponse("role_profile", { workspaceId: "workspace_test", signals: [] });
    }
  });

  await expect(
    runProfileSectionExtraction({
      repository: profileBuildRepository,
      provider,
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id
    })
  ).rejects.toMatchObject({ classification: "final_validation" });

  const traceRows = await pool.query<{ parse_status: string }>(
    "SELECT parse_status FROM provider_traces WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  const memoryCounts = await countWorkerProductMemoryRows(started.run.id);

  // 094 slice 1: the fail-fast serial gate is retired — all five domains run in the concurrency pool
  // (role_profile twice for its bounded in-delivery retry; the four non-core domains once each, landing
  // noEvidence on the default responder). The core validation failure still fails the run terminally
  // after the aggregation pass, and noEvidence domains write a parsed provider trace but zero product
  // memory, so no observations/evidence leak from the failed run.
  expect(provider.callCount()).toBe(6);
  expect(provider.sectionCallCount("role_profile")).toBe(2);
  expect(countParseStatuses(traceRows.rows)).toEqual({ rejected: 1, parsed: 4 });
  expect(memoryCounts.observationRecords).toBe(0);
  expect(memoryCounts.evidenceRefs).toBe(0);
});

test("profile build handler rejects core-section schema output without product memory writes", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  const provider = sectionProviderFake(started.run.id, {
    // External provider boundary fake for handler-level schema rejection coverage.
    role_profile: () => sectionEmitResponse("role_profile", { workspaceId: "workspace_test", signals: [] })
  });
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id
    }
  });

  await expect(handleProfileBuildTask({ repository: profileBuildRepository, provider, task })).rejects.toMatchObject({
    classification: "final_validation"
  });

  const traceRows = await pool.query<{ parse_status: string }>(
    "SELECT parse_status FROM provider_traces WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  const memoryCounts = await countWorkerProductMemoryRows(started.run.id);

  // 094 slice 1: core-section schema rejection still fails the run terminally, but the four non-core
  // domains now run concurrently and land noEvidence (parsed trace, zero product memory) instead of
  // being skipped by the retired fail-fast gate.
  expect(countParseStatuses(traceRows.rows)).toEqual({ rejected: 1, parsed: 4 });
  expect(memoryCounts).toEqual({
    evidenceRefs: 0,
    observationRecords: 0,
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0
  });
});

test("non-core section failure on the final attempt completes partial, skips retention, and keeps sources", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  const provider = sectionProviderFake(started.run.id, {
    dialogue_style: (request) => {
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string; text: string }>;
      const targetRoleId = targetRoles[0]?.id;
      const message = messages[0];
      if (targetRoleId === undefined || message === undefined) {
        throw new Error("Expected extraction request to include target role and message scope.");
      }

      return sectionEmitResponse("dialogue_style", {
        signals: [
          {
            targetRoleHint: targetRoleId,
            observations: [
              { claim: "Target prefers concise replies.", evidencePointers: [{ messageId: message.messageId, quote: message.text }] }
            ]
          }
        ]
      });
    },
    // topic_memory keeps emitting contract-invalid output → failed_validation after the bounded retry.
    topic_memory: () => sectionEmitResponse("topic_memory", { signals: [] })
  });
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id
    }
  });

  const result = await handleProfileBuildTask({
    repository: profileBuildRepository,
    provider,
    task,
    attemptContext: { attemptsMade: 2, maxAttempts: 3 }
  });

  const runRow = await pool.query<{ status: string; result_summary: Record<string, unknown> }>(
    "SELECT status, result_summary FROM profile_build_runs WHERE id = $1",
    [started.run.id]
  );
  const retentionStep = await pool.query<{ status: string; output_summary: Record<string, unknown> }>(
    "SELECT status, output_summary FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'retention_cleanup'",
    [started.run.id]
  );
  const sourceRows = await pool.query<{ lifecycle_status: string; storage_uri: string | null }>(
    "SELECT lifecycle_status, storage_uri FROM source_documents WHERE id = $1",
    [started.run.sourceDocumentIds[0] ?? ""]
  );
  const retainedMessages = await pool.query<{ text: string }>(
    "SELECT text FROM canonical_conversation_messages WHERE source_document_id = $1 ORDER BY order_index ASC",
    [started.run.sourceDocumentIds[0] ?? ""]
  );

  expect(result.extraction?.sectionStatuses.topic_memory).toBe("failed_validation");
  expect(provider.sectionCallCount("topic_memory")).toBe(2);
  // Partial completion is user-visible run truth, and the failed domain forbids source discard.
  expect(runRow.rows[0]?.status).toBe("completed_partial");
  expect(runRow.rows[0]?.result_summary).toMatchObject({
    sectionStatuses: expect.objectContaining({ topic_memory: "failed_validation", dialogue_style: "extracted" })
  });
  expect(retentionStep.rows[0]).toMatchObject({
    status: "skipped",
    output_summary: expect.objectContaining({ skipped: true, reason: "failed_sections_present" })
  });
  expect(sourceRows.rows[0]?.lifecycle_status).not.toBe("discarded");
  expect(sourceRows.rows[0]?.storage_uri).not.toBeNull();
  expect(retainedMessages.rows.every((row) => row.text !== "[discarded after successful merge]")).toBe(true);
});

test("redelivery after a non-core failure retries only the failed domain with zero re-billing", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  let topicHealthy = false;
  const behavior = {
    topic_memory: (request: { providerInput: Record<string, unknown> }, attempt: number): ProfileExtractionProviderResponse => {
      void request;
      void attempt;
      if (!topicHealthy) {
        throw new Error("topic provider temporarily unavailable");
      }

      return sectionEmitResponse("topic_memory", {
        noEvidence: true,
        noEvidenceReason: "No topic stance evidence in the fixture conversation."
      });
    }
  };
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id
    }
  });

  const firstDeliveryProvider = sectionProviderFake(started.run.id, behavior);
  await expect(
    handleProfileBuildTask({
      repository: profileBuildRepository,
      provider: firstDeliveryProvider,
      task,
      attemptContext: { attemptsMade: 0, maxAttempts: 3 }
    })
  ).rejects.toMatchObject({ classification: "retryable_provider" });
  expect(firstDeliveryProvider.callCount()).toBe(6);

  topicHealthy = true;
  const secondDeliveryProvider = sectionProviderFake(started.run.id, behavior);
  const second = await handleProfileBuildTask({
    repository: profileBuildRepository,
    provider: secondDeliveryProvider,
    task,
    attemptContext: { attemptsMade: 1, maxAttempts: 3 }
  });

  const runStatus = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);

  // The four succeeded sections replay as durable no-ops: only topic_memory is re-billed.
  expect(secondDeliveryProvider.callCount()).toBe(1);
  expect(secondDeliveryProvider.sectionCallCount("topic_memory")).toBe(1);
  expect(second.extraction?.outcomes.filter((outcome) => outcome.replayed)).toHaveLength(4);
  expect(second.extraction?.sectionStatuses.topic_memory).toBe("empty_no_evidence");
  expect(runStatus.rows[0]?.status).toBe("completed_no_delta");
});

test("second build over an existing document carries failed and untouched domains byte-identically", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const firstStarted = await createReadyProfileBuildRun();
  const targetRoleId = firstStarted.run.targetRoleIds[0] ?? "";
  const contextRoleId = firstStarted.run.contextRoleIds[0] ?? "";

  // Build 1: real content in relationship (counterpart evidence), topic, and dialogue domains.
  const firstProvider = sectionProviderFake(firstStarted.run.id, {
    dialogue_style: (request) => {
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string; text: string }>;
      return sectionEmitResponse("dialogue_style", {
        signals: [
          {
            targetRoleHint: targetRoles[0]?.id,
            observations: [{ claim: "Target prefers concise replies.", evidencePointers: [{ messageId: messages[0]!.messageId, quote: messages[0]!.text }] }]
          }
        ]
      });
    },
    topic_memory: (request) => {
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string; text: string }>;
      return sectionEmitResponse("topic_memory", {
        signals: [
          {
            targetRoleHint: targetRoles[0]?.id,
            observations: [
              {
                claim: "Target favors a steady release cadence.",
                evidencePointers: [{ messageId: messages[0]!.messageId, quote: messages[0]!.text }],
                scopeHint: { topicLabel: "release cadence" }
              }
            ]
          }
        ]
      });
    },
    relationship_memory: (request) => {
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string; text: string; speaker: string }>;
      return sectionEmitResponse("relationship_memory", {
        signals: [
          {
            targetRoleHint: targetRoles[0]?.id,
            observations: [
              {
                claim: "Target coordinates plans with the context speaker.",
                evidencePointers: [{ messageId: messages[0]!.messageId, quote: messages[0]!.text }],
                scopeHint: { counterpartSpeakerLabel: messages[1]!.speaker }
              }
            ]
          }
        ]
      });
    }
  });
  const firstResult = await handleProfileBuildTask({
    repository: profileBuildRepository,
    provider: firstProvider,
    task: queueTaskSchema.parse({ queueName: "profile-build", jobName: "start_profile_build", payload: { workspaceId: "workspace_test", profileBuildRunId: firstStarted.run.id } })
  });
  expect(firstResult.extraction?.sectionStatuses).toMatchObject({ topic_memory: "extracted", relationship_memory: "extracted", dialogue_style: "extracted" });
  const firstHead = await readHeadDocumentSections(targetRoleId);
  const firstTopicMemories = firstHead.topicMemories as unknown[];
  const firstRelationshipMemories = firstHead.relationshipMemories as unknown[];
  expect(firstTopicMemories.length).toBeGreaterThan(0);
  expect(firstRelationshipMemories.length).toBeGreaterThan(0);

  // Build 2: a fresh dialogue delta lands, but topic_memory stays contract-invalid and fails on the
  // final attempt, so the run completes partial and topic is carried forward from build 1 untouched.
  const secondStarted = await createProfileBuildForExistingRoles(targetRoleId, contextRoleId);
  const secondProvider = sectionProviderFake(secondStarted.run.id, {
    dialogue_style: (request) => {
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string; text: string }>;
      return sectionEmitResponse("dialogue_style", {
        signals: [
          {
            targetRoleHint: targetRoles[0]?.id,
            observations: [{ claim: "Target now asks clarifying questions first.", evidencePointers: [{ messageId: messages[0]!.messageId, quote: messages[0]!.text }] }]
          }
        ]
      });
    },
    topic_memory: () => sectionEmitResponse("topic_memory", { signals: [] })
  });
  const secondResult = await handleProfileBuildTask({
    repository: profileBuildRepository,
    provider: secondProvider,
    task: queueTaskSchema.parse({ queueName: "profile-build", jobName: "start_profile_build", payload: { workspaceId: "workspace_test", profileBuildRunId: secondStarted.run.id } }),
    attemptContext: { attemptsMade: 2, maxAttempts: 3 }
  });

  const runStatus = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [secondStarted.run.id]);
  const secondHead = await readHeadDocumentSections(targetRoleId);

  expect(secondResult.extraction?.sectionStatuses.topic_memory).toBe("failed_validation");
  expect(runStatus.rows[0]?.status).toBe("completed_partial");
  // The head moved to build 2's commit, and its dialogue delta landed.
  expect(secondHead.personaCommitId).not.toBe(firstHead.personaCommitId);
  // The failed domain and the untouched relationship domain are byte-identical to build 1's document.
  expect(JSON.stringify(secondHead.topicMemories)).toBe(JSON.stringify(firstHead.topicMemories));
  expect(JSON.stringify(secondHead.relationshipMemories)).toBe(JSON.stringify(firstHead.relationshipMemories));
});

type FakeBuildAiMessage = Awaited<ReturnType<import("@persona-memory/deepagent-runtime").ProfileBuildLangChainModel["invoke"]>>;

// Builds a fake AIMessage-shaped object with one tool call for the build agent loop.
function buildAgentToolCallMessage(name: string, args: Record<string, unknown>): FakeBuildAiMessage {
  return {
    content: "",
    tool_calls: [{ name, args, id: `call_${name}_${randomUUID().slice(0, 8)}`, type: "tool_call" }],
    response_metadata: { usage: { input_tokens: 50, output_tokens: 10, total_tokens: 60, input_tokens_details: { cached_tokens: 0 } } }
  } as unknown as FakeBuildAiMessage;
}

// Creates a scripted fake build LangChain model keyed by the loop-pinned section, counting invokes.
function createScriptedBuildLangChainModel(
  script: Record<string, FakeBuildAiMessage[]>
): import("@persona-memory/deepagent-runtime").ProfileBuildLangChainModel & { invokeCount(): number } {
  const cursors = new Map<string, number>();
  let invokes = 0;
  return {
    invokeCount: () => invokes,
    ensureFunctionCallingAvailable: async () => {},
    invoke: async (messages) => {
      invokes += 1;
      const humanText = String((messages[1] as { content?: unknown })?.content ?? "");
      const section = /Section = (\w+)/.exec(humanText)?.[1] ?? "unknown";
      const cursor = cursors.get(section) ?? 0;
      cursors.set(section, cursor + 1);
      return script[section]?.[cursor] ?? ({ content: "continue", tool_calls: [] } as unknown as FakeBuildAiMessage);
    }
  };
}

// Builds a per-section noEvidence emit script entry.
function buildAgentNoEvidenceScript(section: string): FakeBuildAiMessage[] {
  return [
    buildAgentToolCallMessage("emit_profile_section_signals", {
      section,
      noEvidence: true,
      noEvidenceReason: "No evidence for this domain in the fixture conversation."
    })
  ];
}

test("langchain build loop rejects workflow-control tools with trace rows and zero persona table writes", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: "workspace_test", profileBuildRunId: started.run.id });
  const forbidden = () => buildAgentToolCallMessage("save_persona_version", { workspaceId: "workspace_test" });
  const model = createScriptedBuildLangChainModel({ role_profile: [forbidden(), forbidden(), forbidden()] });
  const provider: ProfileExtractionProvider = {
    generateProfileExtraction: async () => {
      throw new Error("fixed provider must not be called on the langchain path");
    }
  };

  await expect(
    runProfileSectionExtraction({
      repository: profileBuildRepository,
      provider,
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id,
      runtime: "langchain",
      langchainModel: model
    })
  ).rejects.toMatchObject({ classification: "final_validation" });

  const rejectedRows = await pool.query<{ tool_name: string; status: string; output_summary: Record<string, unknown> }>(
    `SELECT tool_name, status, output_summary FROM workflow_tool_calls
      WHERE profile_build_run_id = $1 AND tool_name = 'save_persona_version'
        AND idempotency_key LIKE '%:role_profile:%'`,
    [started.run.id]
  );
  const memoryCounts = await countWorkerProductMemoryRows(started.run.id);

  expect(rejectedRows.rows.length).toBeGreaterThanOrEqual(3);
  expect(rejectedRows.rows.every((row) => row.status === "rejected")).toBe(true);
  expect(rejectedRows.rows.every((row) => row.output_summary.agentToolKind === "workflow_control")).toBe(true);
  // DB consequence assertion: the loop wrote no persona product memory at all.
  expect(memoryCounts).toEqual({
    evidenceRefs: 0,
    observationRecords: 0,
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0
  });
});

test("langchain dry-run rejection feedback closes the repair loop against real Postgres", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: "workspace_test", profileBuildRunId: started.run.id });
  const canonical = await pool.query<{ source_message_id: string; text: string }>(
    "SELECT source_message_id, text FROM canonical_conversation_messages WHERE source_document_id = $1 ORDER BY order_index ASC",
    [started.run.sourceDocumentIds[0] ?? ""]
  );
  const firstMessage = canonical.rows[0];
  if (firstMessage === undefined) {
    throw new Error("Fixture run has no canonical messages.");
  }
  const prepared = await profileBuildRepository.prepareProfileExtractionInput({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const targetRoleHint = prepared.targetRoles[0]?.id ?? "target_unknown";
  const goodPointer = { messageId: `src1:${firstMessage.source_message_id}`, quote: firstMessage.text };
  const script: Record<string, FakeBuildAiMessage[]> = {
    role_profile: [
      // Round 1: dry-run with a quote that fails verification → rejection + remediation feedback.
      buildAgentToolCallMessage("verify_section_candidates_dryrun", {
        section: "role_profile",
        candidates: [{ targetRoleHint, claim: "Target states a fixture fact.", evidencePointers: [{ messageId: goodPointer.messageId, quote: "not in canonical text" }] }]
      }),
      // Round 2: corrected candidate passes the dry run.
      buildAgentToolCallMessage("verify_section_candidates_dryrun", {
        section: "role_profile",
        candidates: [{ targetRoleHint, claim: "Target states a fixture fact.", evidencePointers: [goodPointer] }]
      }),
      // Round 3: emit the corrected candidate for authoritative verification.
      buildAgentToolCallMessage("emit_profile_section_signals", {
        section: "role_profile",
        signals: [{ targetRoleHint, observations: [{ claim: "Target states a fixture fact.", evidencePointers: [goodPointer] }] }]
      })
    ],
    dialogue_style: buildAgentNoEvidenceScript("dialogue_style"),
    decision_action: buildAgentNoEvidenceScript("decision_action"),
    relationship_memory: buildAgentNoEvidenceScript("relationship_memory"),
    topic_memory: buildAgentNoEvidenceScript("topic_memory")
  };
  const model = createScriptedBuildLangChainModel(script);
  const provider: ProfileExtractionProvider = {
    generateProfileExtraction: async () => {
      throw new Error("fixed provider must not be called on the langchain path");
    }
  };

  const result = await runProfileSectionExtraction({
    repository: profileBuildRepository,
    provider,
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id,
    runtime: "langchain",
    langchainModel: model
  });

  const roleOutcome = result.outcomes.find((outcome) => outcome.section === "role_profile");
  expect(roleOutcome).toMatchObject({ sectionStatus: "extracted", acceptedCount: 1, rejectedCount: 0 });
  const dryRunRows = await pool.query<{ output_summary: Record<string, unknown> }>(
    `SELECT output_summary FROM workflow_tool_calls
      WHERE profile_build_run_id = $1 AND tool_name = 'verify_section_candidates_dryrun'
      ORDER BY idempotency_key ASC`,
    [started.run.id]
  );
  expect(dryRunRows.rows).toHaveLength(2);
  const rejectedCounts = dryRunRows.rows.map((row) => row.output_summary.rejectedCount).sort();
  // One dry-run round rejected the bad quote, the corrected round passed — the in-loop feedback
  // closure的结构性证明: the second-round candidate is then authoritatively accepted.
  expect(rejectedCounts).toEqual([0, 1]);
  const accepted = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM observation_records WHERE profile_build_run_id = $1 AND validation_status = 'validated'",
    [started.run.id]
  );
  expect(accepted.rows[0]?.count).toBe(1);
  // Per-section agent summary is persisted with strategy langchain and no fallback.
  const roleStep = await pool.query<{ output_summary: Record<string, unknown> }>(
    "SELECT output_summary FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'extract_profile_patch:role_profile'",
    [started.run.id]
  );
  expect(roleStep.rows[0]?.output_summary.agentRunSummary).toMatchObject({ strategy: "langchain", stopReason: "completed", rounds: 3 });
});

test("langchain build handler completes end-to-end and replays with zero model invokes", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  const script = Object.fromEntries(
    ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"].map((section) => [
      section,
      buildAgentNoEvidenceScript(section)
    ])
  );
  const model = createScriptedBuildLangChainModel(script);
  const provider: ProfileExtractionProvider = {
    generateProfileExtraction: async () => {
      throw new Error("fixed provider must not be called on the langchain path");
    }
  };
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: { workspaceId: "workspace_test", profileBuildRunId: started.run.id }
  });

  const first = await handleProfileBuildTask({
    repository: profileBuildRepository,
    provider,
    task,
    buildRuntime: "langchain",
    buildLangchainModel: model
  });
  const invokesAfterFirst = model.invokeCount();
  const second = await handleProfileBuildTask({
    repository: profileBuildRepository,
    provider,
    task,
    buildRuntime: "langchain",
    buildLangchainModel: model
  });

  expect(first.extraction?.sectionStatuses).toMatchObject({ role_profile: "empty_no_evidence" });
  expect(invokesAfterFirst).toBe(5);
  // task 086 terminal-skip: redelivery of the already-completed run is short-circuited by the
  // markProfileBuildStarted terminal guard (supersedes the old trace_already_finalized replay label).
  expect(second.skippedReason).toBe("run_already_terminal");
  // Replay performed zero additional model invokes.
  expect(model.invokeCount()).toBe(invokesAfterFirst);
});

test("profile build worker run classifies provider failures as retryable", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const workerRunRepository = new WorkerRunRepository(pool);
  const started = await createReadyProfileBuildRun();
  const provider: ProfileExtractionProvider = {
    // External provider boundary fake for retryable provider failure classification.
    generateProfileExtraction: async () => {
      throw new Error("provider temporarily unavailable");
    }
  };
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id
    }
  });
  const jobId = `job_provider_failure_${randomUUID()}`;

  await expect(
    runWithWorkerRunLog(
      workerRunRepository,
      {
        workspaceId: "workspace_test",
        queueName: "profile-build",
        jobId,
        workerName: "profile-build-worker",
        attemptNumber: 1
      },
      async () => {
        await handleProfileBuildTask({ repository: profileBuildRepository, provider, task });
      }
    )
  ).rejects.toMatchObject({ classification: "retryable_provider" });

  const runs = await workerRunRepository.listByJobId(jobId);
  const traceRows = await pool.query<{ parse_status: string }>(
    "SELECT parse_status FROM provider_traces WHERE profile_build_run_id = $1",
    [started.run.id]
  );

  expect(runs).toHaveLength(1);
  expect(runs[0]).toMatchObject({ status: "retryable_failed", queueName: "profile-build" });
  // 094 slice 1: every domain runs in the concurrency pool, so a provider that fails for all sections
  // records five failed provider traces (was one under the retired fail-fast gate). The core failure
  // still classifies the run as retryable_provider.
  expect(countParseStatuses(traceRows.rows)).toEqual({ failed: 5 });
});

test("agent chat transcript import handler queues user-owned profile build", async () => {
  const importRepository = new AgentChatTranscriptImportRepository(pool, {
  chatSessionSummarizer: {
    async summarizeChatSession() {
      return { summaryText: "双方就近况与往昔交换了看法，气氛平和，话题留待下次继续。" };
    }
  }
});
  const scope = await createReadyAgentChatImportScope();
  const sourceDocumentId = `source_worker_chat_import_${randomUUID()}`;
  const task = queueTaskSchema.parse({
    queueName: "chat-transcript-import",
    jobName: "import_agent_chat_transcript",
    payload: {
      workspaceId: "workspace_test",
      sessionId: scope.sessionId,
      sourceDocumentId,
      allowedUpdateOwnerRoleId: scope.userRoleId,
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      modelRef: "model.test"
    }
  });

  const result = await handleAgentChatTranscriptImportTask({ repository: importRepository, task });
  const memoryCounts = await countWorkerProductMemoryRows(result.profileBuild.run.id);

  expect(result.sourceDocument).toMatchObject({ id: sourceDocumentId, sourceKind: "agent_chat_transcript" });
  expect(result.profileBuild.run).toMatchObject({
    targetRoleIds: [scope.userRoleId],
    contextRoleIds: [scope.personaTargetRoleId],
    status: "queued"
  });
  expect(result.profileBuild.outbox).toMatchObject({ queueName: "profile-build", jobName: "start_profile_build" });
  expect(memoryCounts).toEqual({
    evidenceRefs: 0,
    observationRecords: 0,
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0
  });
});

test("readiness helper reports Redis ping and queue depth", async () => {
  const client = new BullMqTaskClient(redisConfig);
  try {
    const readiness = await collectWorkerReadiness(client);
    expect(readiness.redisPing).toBe("PONG");
    expect(readiness.queues.some((queue) => queue.queueName === "profile-build")).toBe(true);
  } finally {
    await client.close();
  }
});

test("worker heartbeat writes a fresh row after the first tick and removes it on stop", async () => {
  const heartbeatRepository = new WorkerHeartbeatRepository(pool);
  const client = new BullMqTaskClient(redisConfig);
  const workerId = `worker_heartbeat_${randomUUID()}`;
  try {
    // A long interval keeps the loop from writing again mid-test; the first heartbeat is synchronous.
    const heartbeat = await startWorkerHeartbeat({
      repository: heartbeatRepository,
      taskClient: client,
      workerId,
      workerName: "persona-memory-worker",
      queues: ["profile-build", "chat-transcript-import", "chat-response", "persona-embedding"],
      intervalMs: 60_000
    });
    const rowAfterStart = await pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM worker_heartbeats WHERE id = $1",
      [workerId]
    );
    const healthyAfterStart = await heartbeatRepository.isWorkerQueueHealthy({ queueName: "profile-build", freshnessMs: 45_000 });

    await heartbeat.stop();
    const rowAfterStop = await pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM worker_heartbeats WHERE id = $1",
      [workerId]
    );
    const healthyAfterStop = await heartbeatRepository.isWorkerQueueHealthy({ queueName: "profile-build", freshnessMs: 45_000 });

    // The synchronous first tick pinged Redis and upserted, so the queue reads healthy; stop() deletes it.
    expect(rowAfterStart.rows[0]?.count).toBe(1);
    expect(healthyAfterStart).toBe(true);
    expect(rowAfterStop.rows[0]?.count).toBe(0);
    // With the only heartbeat row deleted (isolated test schema), the queue reads unhealthy again.
    expect(healthyAfterStop).toBe(false);
  } finally {
    await client.close();
  }
});

test("profile build handler skips an already-terminal run without writing state or calling the provider", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  // Simulate a stale Redis job / stalled-job reinjection: the run is already terminal before delivery.
  await pool.query("UPDATE profile_build_runs SET status = 'failed', updated_at = now() WHERE id = $1", [started.run.id]);
  let providerCalls = 0;
  const provider: ProfileExtractionProvider = {
    // External provider boundary that must never run for a terminal run.
    generateProfileExtraction: async () => {
      providerCalls += 1;
      throw new Error("provider must not run for a terminal profile build run");
    }
  };
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: { workspaceId: "workspace_test", profileBuildRunId: started.run.id }
  });
  const stepsBefore = await countRunSteps(started.run.id);
  const toolCallsBefore = await countRunToolCalls(started.run.id);

  const result = await handleProfileBuildTask({
    repository: profileBuildRepository,
    provider,
    task,
    lease: { ttlMs: 180_000, renewMs: 30_000, owner: `worker_terminal_${randomUUID()}` }
  });

  const stepsAfter = await countRunSteps(started.run.id);
  const toolCallsAfter = await countRunToolCalls(started.run.id);
  const runStatus = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);

  expect(result.skippedReason).toBe("run_already_terminal");
  expect(result.started.alreadyTerminal).toBe(true);
  expect(providerCalls).toBe(0);
  expect(stepsAfter).toBe(stepsBefore);
  expect(toolCallsAfter).toBe(toolCallsBefore);
  expect(runStatus.rows[0]?.status).toBe("failed");
});

test("profile build handler stamps a running lease and repository renewal reports lost after the run leaves running", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  const provider = providerReturningAcceptedSignal(started.run.id);
  const owner = `worker_lease_${randomUUID()}`;
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: { workspaceId: "workspace_test", profileBuildRunId: started.run.id }
  });

  // The handler starts the lease renewal timer and its finally must clear it on completion; a leaked
  // interval would keep this vitest run alive, so a clean exit is itself part of the assertion.
  const result = await handleProfileBuildTask({
    repository: profileBuildRepository,
    provider,
    task,
    lease: { ttlMs: 180_000, renewMs: 30_000, owner }
  });

  const leaseRow = await pool.query<{ lease_expires_at: string | null; lease_owner: string | null }>(
    "SELECT lease_expires_at, lease_owner FROM profile_build_runs WHERE id = $1",
    [started.run.id]
  );
  // Once the run has finished it is no longer running, so a late renewal reports lost (the sweeper
  // predicate only renews running runs) and the worker would stop its timer.
  const renewAfterTerminal = await profileBuildRepository.renewProfileBuildRunLease({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id,
    leaseTtlMs: 180_000,
    leaseOwner: owner
  });

  expect(result.started.run.status).toBe("running");
  expect(leaseRow.rows[0]?.lease_expires_at).not.toBeNull();
  expect(leaseRow.rows[0]?.lease_owner).toBe(owner);
  expect(renewAfterTerminal).toBe("lost");
});

test("worker job failure handler ignores attempts that still have retries left", async () => {
  const exhausted: JobExhaustionInput[] = [];
  await handleWorkerJobFailure({
    queueName: "profile-build",
    job: fakeFailedJob({ attemptsMade: 1, attempts: 3 }),
    error: new WorkerProviderError("Provider unavailable."),
    onJobExhausted: async (input) => {
      exhausted.push(input);
    }
  });

  expect(exhausted).toHaveLength(0);
});

test("worker job failure handler invokes exhaustion callback on the final attempt", async () => {
  const exhausted: JobExhaustionInput[] = [];
  const error = new WorkerProviderError("Provider unavailable.");
  await handleWorkerJobFailure({
    queueName: "profile-build",
    job: fakeFailedJob({ attemptsMade: 3, attempts: 3 }),
    error,
    onJobExhausted: async (input) => {
      exhausted.push(input);
    }
  });

  expect(exhausted).toHaveLength(1);
  expect(exhausted[0]?.jobId).toBe("job_fake_failure");
  expect(exhausted[0]?.error).toBe(error);
  expect(exhausted[0]?.task).toEqual({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: { workspaceId: "workspace_test", profileBuildRunId: "run_fake_failure" }
  });
});

test("worker job failure handler treats UnrecoverableError as exhausted with retries left", async () => {
  const exhausted: JobExhaustionInput[] = [];
  await handleWorkerJobFailure({
    queueName: "profile-build",
    job: fakeFailedJob({ attemptsMade: 1, attempts: 3 }),
    error: new UnrecoverableError("Final validation failure."),
    onJobExhausted: async (input) => {
      exhausted.push(input);
    }
  });

  expect(exhausted).toHaveLength(1);
});

test("worker job failure handler never throws for missing jobs or failing callbacks", async () => {
  await expect(
    handleWorkerJobFailure({
      queueName: "profile-build",
      job: undefined,
      error: new WorkerProviderError("Provider unavailable."),
      onJobExhausted: async () => {
        throw new Error("callback should not run without a job");
      }
    })
  ).resolves.toBeUndefined();

  await expect(
    handleWorkerJobFailure({
      queueName: "profile-build",
      job: fakeFailedJob({ attemptsMade: 3, attempts: 3 }),
      error: new WorkerProviderError("Provider unavailable."),
      onJobExhausted: async () => {
        throw new Error("callback exploded");
      }
    })
  ).resolves.toBeUndefined();
});

test("wrapWorkerErrorForRetry converts final classifications into UnrecoverableError", () => {
  const finalError = new WorkerFinalValidationError("Malformed payload.");
  const wrappedFinal = wrapWorkerErrorForRetry(finalError);
  expect(wrappedFinal).toBeInstanceOf(UnrecoverableError);
  expect((wrappedFinal as Error).message).toBe("Malformed payload.");
  expect(exhaustionFailureCode(wrappedFinal as Error)).toBe("WORKER_FINAL_VALIDATION");

  const retryableError = new WorkerProviderError("Provider timed out.");
  expect(wrapWorkerErrorForRetry(retryableError)).toBe(retryableError);
  expect(exhaustionFailureCode(retryableError)).toBe("WORKER_RETRYABLE_PROVIDER");
});

test("queue worker invokes exhaustion callback exactly once after retryable attempts run out", { timeout: 30_000 }, async () => {
  const workerRunRepository = new WorkerRunRepository(pool);
  const client = new BullMqTaskClient(redisConfig);
  const exhausted: JobExhaustionInput[] = [];
  const task: QueueTask = {
    queueName: "chat-response",
    jobName: "generate_persona_chat_reply",
    payload: { workspaceId: "workspace_test", sessionId: "session_exhaust_retryable", userMessageId: `message_${randomUUID()}` }
  };
  const worker = createQueueWorker({
    config: redisConfig,
    queueName: "chat-response",
    workerRunRepository,
    handler: async () => {
      throw new WorkerProviderError("Provider unavailable for exhaustion test.");
    },
    onJobExhausted: async (input) => {
      exhausted.push(input);
    }
  });

  try {
    const enqueued = await client.enqueue(task);
    await waitForCondition(() => exhausted.length >= 1, 25_000);
    // Give a grace window so a second spurious callback would be observed.
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(exhausted).toHaveLength(1);
    expect(exhausted[0]?.jobId).toBe(enqueued.jobId);
    const attempts = await workerRunRepository.listByJobId(enqueued.jobId);
    expect(attempts).toHaveLength(3);
    expect(attempts.every((attempt) => attempt.status === "retryable_failed")).toBe(true);
  } finally {
    await worker.close();
    await client.close();
  }
});

test("queue worker fails final classified errors immediately without retries", { timeout: 30_000 }, async () => {
  const workerRunRepository = new WorkerRunRepository(pool);
  const client = new BullMqTaskClient(redisConfig);
  const exhausted: JobExhaustionInput[] = [];
  const task: QueueTask = {
    queueName: "chat-response",
    jobName: "generate_persona_chat_reply",
    payload: { workspaceId: "workspace_test", sessionId: "session_exhaust_final", userMessageId: `message_${randomUUID()}` }
  };
  const worker = createQueueWorker({
    config: redisConfig,
    queueName: "chat-response",
    workerRunRepository,
    handler: async () => {
      throw new WorkerFinalValidationError("Malformed payload for final failure test.");
    },
    onJobExhausted: async (input) => {
      exhausted.push(input);
    }
  });

  try {
    const enqueued = await client.enqueue(task);
    await waitForCondition(() => exhausted.length >= 1, 25_000);
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(exhausted).toHaveLength(1);
    const attempts = await workerRunRepository.listByJobId(enqueued.jobId);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.status).toBe("final_failed");
  } finally {
    await worker.close();
    await client.close();
  }
});

test("job exhaustion flips chat outbox to failed_final so response status reports failed", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const outboxRepository = new QueueOutboxRepository(pool);
  const scope = await createChatReplyStatusScope();
  const sent = await chatRepository.appendUserMessageAndEnqueueReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    messageText: "Will this reply ever arrive?"
  });

  await outboxRepository.markFailedFinalByJobId("workspace_test", sent.outbox.jobId, "CHAT_REPLY_PROVIDER_FAILURE");
  const failedStatus = await chatRepository.getPersonaChatResponseStatus({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: sent.message.id
  });

  expect(failedStatus).toMatchObject({ status: "failed", failureCode: "CHAT_REPLY_PROVIDER_FAILURE" });
});

test("failed_final outbox flip never overrides a durable completed reply", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const outboxRepository = new QueueOutboxRepository(pool);
  const scope = await createChatReplyStatusScope();
  const sent = await chatRepository.appendUserMessageAndEnqueueReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    messageText: "This reply lands before the flip."
  });
  const traceId = `chat_trace_${randomUUID()}`;
  const personaMessageId = `chat_message_${randomUUID()}`;
  await pool.query(
    `INSERT INTO persona_chat_traces
       (id, workspace_id, session_id, user_message_id, target_role_ids, used_persona_commit_ids, used_profile_block_ids, tool_call_trace_ids, reply_status, prompt_version, policy_version)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, 'answered', 'prompt.v1', 'policy.v1')`,
    [traceId, "workspace_test", scope.sessionId, sent.message.id, JSON.stringify([scope.personaTargetRoleId]), JSON.stringify([]), JSON.stringify([]), JSON.stringify([])]
  );
  await pool.query(
    `INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, channel, content_kind, text, reply_status, trace_id)
     VALUES ($1, $2, $3, 'assistant', 'chat', 'text', 'Persona reply.', 'answered', $4)`,
    [personaMessageId, "workspace_test", scope.sessionId, traceId]
  );

  await outboxRepository.markFailedFinalByJobId("workspace_test", sent.outbox.jobId, "CHAT_REPLY_PROVIDER_FAILURE");
  const status = await chatRepository.getPersonaChatResponseStatus({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: sent.message.id
  });

  expect(status).toMatchObject({ status: "completed", traceId, personaMessageId });
});

test("langchain runtime persists model-selected read, signals, status, and generate calls in trace order", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("The profile says to answer with a concise plan.");
  const scope = await createLangChainChatRuntimeScope("How would the target answer about planning?");
  const model = createScriptedPersonaChatModel([
    personaChatToolCall("search_topic_memory", {
      workspaceId: "workspace_test",
      roleId: scope.targetRoleId,
      personaCommitId: scope.commitId,
      query: "planning"
    }),
    personaChatToolCall("emit_persona_reply_signals", {
      ambiguitySignals: [],
      missingProfileSignals: [],
      topicHint: "planning"
    })
  ]);
  const orchestrator = createLangChainPersonaChatOrchestrator({ chatRepository, provider, model });

  const first = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });
  const trace = await getChatTraceById(requireTraceId(first.traceId));
  const toolCalls = await listChatTraceToolCalls(requireTraceId(first.traceId));
  const toolNames = toolCalls.map((toolCall) => toolCall.toolName);
  // S2: the retrieval loop's intermediate turns land as ordered trace-channel message rows tagged
  // with this trace id (assistant tool_use rounds + tool_result rounds), turn_index strictly
  // increasing, and the final chat reply sorts last.
  const loopRows = await listTraceChannelMessages(scope.sessionId);
  const second = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });
  const loopRowsAfterReplay = await listTraceChannelMessages(scope.sessionId);

  expect(first).toMatchObject({ status: "completed", replyStatus: "answered" });
  expect(trace).toMatchObject({
    strategy: "langchain",
    fallbackReason: null,
    rounds: 2,
    stopReason: "completed",
    replyStatus: "answered"
  });
  // Tool surface v2: the deterministic identity fetch precedes the model-selected memory search.
  expect(toolNames).toEqual([
    "fetch_persona_identity",
    "search_topic_memory",
    "emit_persona_reply_signals",
    "assess_persona_reply_status",
    "generate_persona_reply"
  ]);
  expect(toolNames.indexOf("assess_persona_reply_status")).toBeLessThan(toolNames.indexOf("generate_persona_reply"));
  expect(toolCalls[0]).toMatchObject({ toolName: "fetch_persona_identity", toolKind: "profile_read", status: "succeeded" });
  expect(second).toMatchObject({ status: "already_completed", traceId: first.traceId });
  await expect(countPersonaReplies(scope.sessionId)).resolves.toBe(1);
  expect(provider.generatePersonaReply).toHaveBeenCalledTimes(1);
  // Trace-channel loop rows exist, are tagged with the trace, strictly ordered, and start with a
  // tool_use round; the idempotent replay never duplicates them.
  expect(loopRows.length).toBeGreaterThan(0);
  expect(loopRows.every((row) => row.channel === "trace" && row.traceId === first.traceId)).toBe(true);
  expect(loopRows[0]).toMatchObject({ sender: "assistant", contentKind: "tool_use" });
  expect(loopRows.some((row) => row.sender === "tool" && row.contentKind === "tool_result")).toBe(true);
  const turnIndexes = loopRows.map((row) => row.turnIndex);
  expect(turnIndexes).toEqual([...turnIndexes].sort((left, right) => left - right));
  expect(loopRowsAfterReplay.map((row) => row.id)).toEqual(loopRows.map((row) => row.id));
});

test("langchain runtime rejects workflow-control tool calls without profile-block writes", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("Fallback fixed plan reply.");
  const scope = await createLangChainChatRuntimeScope("Try a write tool before answering.");
  const beforeProfileBlocks = await countTargetProfileBlocks(scope.targetRoleId);
  const model = createScriptedPersonaChatModel([
    personaChatToolCall("merge_profile_patch", {
      profileBuildRunId: "run_forbidden"
    })
  ]);
  const orchestrator = createLangChainPersonaChatOrchestrator({ chatRepository, provider, model });

  const result = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });
  const trace = await getChatTraceById(requireTraceId(result.traceId));
  const toolCalls = await listChatTraceToolCalls(requireTraceId(result.traceId));

  expect(trace).toMatchObject({
    strategy: "fixed",
    fallbackReason: "unknown_tool:merge_profile_patch",
    stopReason: "fallback"
  });
  // The identity fetch precedes the rejected workflow-control row, so match by name, not index.
  expect(toolCalls.find((toolCall) => toolCall.toolName === "merge_profile_patch")).toMatchObject({
    toolName: "merge_profile_patch",
    toolKind: "workflow_control",
    status: "rejected"
  });
  await expect(countTargetProfileBlocks(scope.targetRoleId)).resolves.toBe(beforeProfileBlocks);
});

test("langchain runtime records a zod tool argument rejection and still answers voice-only", async () => {
  // ADR-017 revision (b): a malformed model read (zod rejection) leaving zero retrieved blocks and
  // no ambiguity is a legitimate voice-only turn — the run STAYS langchain and locks answered. The
  // langchain_zero_blocks fixed-fallback trigger was abolished; the rejected read is still audited.
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("Answered voice-only after a malformed tool request.");
  const scope = await createLangChainChatRuntimeScope("Answer after a malformed tool request.");
  const model = createScriptedPersonaChatModel([
    // Missing the mandatory `query` argument → zod rejection inside the known v2 search tool.
    personaChatToolCall("search_topic_memory", {
      workspaceId: "workspace_test",
      roleId: scope.targetRoleId
    }),
    personaChatToolCall("emit_persona_reply_signals", {
      ambiguitySignals: [],
      missingProfileSignals: [],
      topicHint: null
    })
  ]);
  const orchestrator = createLangChainPersonaChatOrchestrator({ chatRepository, provider, model });

  const result = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });
  const trace = await getChatTraceById(requireTraceId(result.traceId));
  const toolCalls = await listChatTraceToolCalls(requireTraceId(result.traceId));
  const toolPairs = toolCalls.map((toolCall) => [toolCall.toolName, toolCall.status]);

  expect(trace).toMatchObject({
    strategy: "langchain",
    fallbackReason: null,
    stopReason: "completed",
    replyStatus: "answered"
  });
  // The malformed model read is still recorded as a rejected tool call; no fixed fallback runs.
  expect(toolPairs).toContainEqual(["search_topic_memory", "rejected"]);
  expect(toolPairs).not.toContainEqual(["list_workspace_roles", "succeeded"]);
  const toolNames = toolCalls.map((toolCall) => toolCall.toolName);
  expect(toolNames.indexOf("assess_persona_reply_status")).toBeLessThan(toolNames.indexOf("generate_persona_reply"));
});

test("langchain capability failure falls back to fixed retrieval and writes one reply", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("Fixed fallback reply.");
  const scope = await createLangChainChatRuntimeScope("Fallback should still answer from fixed retrieval about planning.");
  const model = createFailingCapabilityPersonaChatModel("capability probe failed for test");
  const orchestrator = createLangChainPersonaChatOrchestrator({ chatRepository, provider, model });

  const result = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });
  const trace = await getChatTraceById(requireTraceId(result.traceId));
  const toolCalls = await listChatTraceToolCalls(requireTraceId(result.traceId));

  expect(trace).toMatchObject({
    strategy: "fixed",
    fallbackReason: "capability probe failed for test",
    rounds: 0,
    stopReason: "fallback"
  });
  expect(toolCalls.map((toolCall) => toolCall.toolName)).toEqual([
    "fetch_persona_identity",
    "list_workspace_roles",
    "search_relationship_memory",
    "search_topic_memory",
    "search_decision_memory",
    "assess_persona_reply_status",
    "generate_persona_reply"
  ]);
  await expect(countPersonaReplies(scope.sessionId)).resolves.toBe(1);
});

test("langchain runtime with zero retrieved blocks stays langchain and answers voice-only", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("Voice-only greeting answer with zero retrieval hits.");
  const scope = await createLangChainChatRuntimeScope("How should the target answer about planning?");
  // ADR-017 revision (b): a model that emits signals but reads no blocks is a legitimate 寒暄轮
  // voice-only state, not an empty persona. The run STAYS langchain and locks answered — the old
  // langchain_zero_blocks fixed-fallback trigger was abolished.
  const model = createScriptedPersonaChatModel([
    personaChatToolCall("emit_persona_reply_signals", {
      ambiguitySignals: [],
      missingProfileSignals: [],
      topicHint: null
    })
  ]);
  const orchestrator = createLangChainPersonaChatOrchestrator({ chatRepository, provider, model });

  const result = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });
  const trace = await getChatTraceById(requireTraceId(result.traceId));
  const toolNames = (await listChatTraceToolCalls(requireTraceId(result.traceId))).map((toolCall) => toolCall.toolName);

  expect(trace).toMatchObject({
    strategy: "langchain",
    fallbackReason: null,
    stopReason: "completed",
    replyStatus: "answered"
  });
  // No fixed fallback ran: the deterministic fixed-plan list_workspace_roles row is absent.
  expect(toolNames).not.toContain("list_workspace_roles");
  expect(toolNames).toContain("emit_persona_reply_signals");
  expect(toolNames.indexOf("assess_persona_reply_status")).toBeLessThan(toolNames.indexOf("generate_persona_reply"));
  await expect(countPersonaReplies(scope.sessionId)).resolves.toBe(1);
});

test("langchain runtime records relationship block ids selected by the model", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("Relationship-grounded reply.");
  const scope = await createLangChainChatRuntimeScope("结合李雷和目标角色的协作关系，应该怎么回应？", {
    counterpartDisplayName: "李雷"
  });
  const model = createScriptedPersonaChatModel([
    personaChatToolCall("search_relationship_memory", {
      workspaceId: "workspace_test",
      roleId: scope.targetRoleId,
      counterpartRoleId: requireScopeValue(scope.counterpartRoleId),
      personaCommitId: scope.commitId,
      query: "协作关系"
    }),
    personaChatToolCall("emit_persona_reply_signals", {
      ambiguitySignals: [],
      missingProfileSignals: [],
      topicHint: null
    })
  ]);
  const orchestrator = createLangChainPersonaChatOrchestrator({ chatRepository, provider, model });

  const result = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });

  await expect(getChatTraceProfileBlockIds(requireTraceId(result.traceId))).resolves.toContain(requireScopeValue(scope.relationshipBlockId));
});

test("langchain runtime persists Chinese ambiguity signals as model-sourced clarification", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("你想问的是哪一个具体话题？");
  const scope = await createLangChainChatRuntimeScope("那件事你怎么看？");
  const model = createScriptedPersonaChatModel([
    personaChatToolCall("emit_persona_reply_signals", {
      ambiguitySignals: ["topic is ambiguous"],
      missingProfileSignals: [],
      topicHint: null
    })
  ]);
  const orchestrator = createLangChainPersonaChatOrchestrator({ chatRepository, provider, model });

  const result = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });
  const trace = await getChatTraceById(requireTraceId(result.traceId));
  const statusToolCall = (await listChatTraceToolCalls(requireTraceId(result.traceId))).find(
    (toolCall) => toolCall.toolName === "assess_persona_reply_status"
  );

  expect(trace).toMatchObject({ strategy: "langchain", fallbackReason: null, replyStatus: "needs_clarification" });
  expect(statusToolCall?.outputSummary).toMatchObject({
    status: "needs_clarification",
    reasonCode: "ambiguous_topic",
    signalSource: "model"
  });
});

interface LangChainChatRuntimeScope {
  sessionId: string;
  userMessageId: string;
  targetRoleId: string;
  commitId: string;
  counterpartRoleId?: string;
  relationshipBlockId?: string;
  topicBlockId?: string;
}

interface ScriptedPersonaChatToolCall {
  name: string;
  args: Record<string, unknown>;
}

interface ChatTraceMetadataRow {
  strategy: "fixed" | "langchain" | null;
  fallbackReason: string | null;
  rounds: number | null;
  stopReason: "completed" | "max_rounds" | "fallback" | "already_completed" | null;
  replyStatus: "answered" | "needs_clarification" | "insufficient_profile";
}

interface ChatTraceToolCallRow {
  toolName: string;
  toolKind: string;
  status: string;
  outputSummary: unknown;
}

// Creates an orchestrator with real chat/read repositories and an injected scripted LangChain model.
function createLangChainPersonaChatOrchestrator(input: {
  chatRepository: PersonaChatTraceRepository;
  provider: PersonaChatFinalReplyProvider;
  model: PersonaChatLangChainModel;
}): PersonaChatOrchestrator {
  return new PersonaChatOrchestrator({
    profileReader: new PersonaChatReadRepository(pool),
    provider: input.provider,
    repository: input.chatRepository,
    runtime: "langchain",
    langchainModel: input.model
  });
}

// Creates a fake final-reply provider boundary while keeping DB/read/runtime code real.
function createPersonaChatReplyProvider(messageText: string): PersonaChatFinalReplyProvider & { generatePersonaReply: ReturnType<typeof vi.fn> } {
  return {
    generatePersonaReply: vi.fn(async () => ({
      responseId: "resp_persona_chat_test",
      modelRef: "model.test",
      finalOutput: { messageText },
      outputTextLength: messageText.length,
      redactedResponse: { responseId: "resp_persona_chat_test", outputTextLength: messageText.length },
      tokenUsage: { total_tokens: 32 },
      latencyMs: 10
    }))
  };
}

// Creates a scripted model that returns one tool call per invoke.
function createScriptedPersonaChatModel(script: ScriptedPersonaChatToolCall[]): PersonaChatLangChainModel {
  let index = 0;

  return {
    async ensureFunctionCallingAvailable() {
      return;
    },
    async invoke() {
      const step = script[index];
      index += 1;
      if (step === undefined) {
        return { content: "continue", tool_calls: [] } as unknown as Awaited<ReturnType<PersonaChatLangChainModel["invoke"]>>;
      }

      return {
        content: "",
        tool_calls: [{ name: step.name, args: step.args, id: `${step.name}_${index}`, type: "tool_call" }]
      } as unknown as Awaited<ReturnType<PersonaChatLangChainModel["invoke"]>>;
    }
  };
}

// Creates a model whose process-level capability probe fails.
function createFailingCapabilityPersonaChatModel(message: string): PersonaChatLangChainModel {
  return {
    async ensureFunctionCallingAvailable() {
      throw new Error(message);
    },
    async invoke() {
      throw new Error("invoke should not run after failed capability probe");
    }
  };
}

// Builds one scripted tool call step.
function personaChatToolCall(name: string, args: Record<string, unknown>): ScriptedPersonaChatToolCall {
  return { name, args };
}

// Creates a target role with active profile blocks plus one queued user chat message.
async function createLangChainChatRuntimeScope(
  messageText: string,
  input: { counterpartDisplayName?: string } = {}
): Promise<LangChainChatRuntimeScope> {
  const suffix = randomUUID().slice(0, 8);
  const targetRoleId = `role_langchain_${suffix}`;
  const counterpartRoleId = input.counterpartDisplayName === undefined ? undefined : `role_counterpart_${suffix}`;
  const commitId = `commit_langchain_${suffix}`;
  await pool.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class) VALUES ($1, 'workspace_test', $2, '[]'::jsonb, 'target')",
    [targetRoleId, `LangChain Target ${suffix}`]
  );
  if (counterpartRoleId !== undefined && input.counterpartDisplayName !== undefined) {
    await pool.query(
      "INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class) VALUES ($1, 'workspace_test', $2, '[]'::jsonb, 'context')",
      [counterpartRoleId, input.counterpartDisplayName]
    );
  }
  await pool.query(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, trigger, source_manifest_hash, profile_document_hash)
     VALUES ($1, 'workspace_test', $2, 1, 'conversation_profile_merge', $3, $4)`,
    [commitId, targetRoleId, `source_langchain_${suffix}`, `document_langchain_${suffix}`]
  );
  await insertLangChainProfileBlock(targetRoleId, commitId, "role_profile", "Prefers concise planning answers.");
  await insertLangChainProfileBlock(targetRoleId, commitId, "dialogue_style", "Uses calm, direct wording.");
  await insertLangChainProfileBlock(targetRoleId, commitId, "decision_action", "Turns fuzzy asks into explicit next steps.");
  const topicBlockId = await insertLangChainProfileBlock(targetRoleId, commitId, "topic_memory", "Planning memories mention execution risk.", {
    topicKey: "planning"
  });
  const relationshipBlockId =
    counterpartRoleId === undefined
      ? undefined
      : await insertLangChainProfileBlock(targetRoleId, commitId, "relationship_memory", "Relationship memory says to align expectations first.", {
          counterpartRoleId
        });
  await pool.query("INSERT INTO persona_heads (workspace_id, target_role_id, active_commit_id) VALUES ('workspace_test', $1, $2)", [
    targetRoleId,
    commitId
  ]);

  const chatRepository = new PersonaChatTraceRepository(pool);
  const session = await chatRepository.startPersonaChatSession({
    workspaceId: "workspace_test",
    targetRoleId,
    defaultCommitId: commitId,
    title: "LangChain runtime test"
  });
  const sent = await chatRepository.appendUserMessageAndEnqueueReply({
    workspaceId: "workspace_test",
    sessionId: session.id,
    messageText
  });

  return {
    sessionId: session.id,
    userMessageId: sent.message.id,
    targetRoleId,
    commitId,
    topicBlockId,
    ...(counterpartRoleId === undefined ? {} : { counterpartRoleId }),
    ...(relationshipBlockId === undefined ? {} : { relationshipBlockId })
  };
}

// Inserts one read-tool-facing ProfileBlock row for the LangChain runtime tests.
async function insertLangChainProfileBlock(
  targetRoleId: string,
  commitId: string,
  section: "role_profile" | "dialogue_style" | "decision_action" | "relationship_memory" | "topic_memory",
  sentence: string,
  input: { counterpartRoleId?: string; topicKey?: string } = {}
): Promise<string> {
  const blockId = `block_${section}_${randomUUID().slice(0, 8)}`;
  const content = [
    "[ProfileBlock]",
    `blockId: ${blockId}`,
    "workspace: workspace_test",
    `role: ${targetRoleId}`,
    `commit: ${commitId}`,
    `section: ${section}`,
    "content:",
    `- ${sentence}`,
    "[/ProfileBlock]"
  ].join("\n");
  await pool.query(
    `INSERT INTO persona_profile_blocks
       (id, workspace_id, target_role_id, persona_commit_id, section, counterpart_role_id, topic_key, content, content_hash)
     VALUES ($1, 'workspace_test', $2, $3, $4, $5, $6, $7, $8)`,
    [blockId, targetRoleId, commitId, section, input.counterpartRoleId ?? null, input.topicKey ?? null, content, sha256Hex(content)]
  );
  return blockId;
}

// Reads one trace metadata row for P3 runtime assertions.
async function getChatTraceById(traceId: string): Promise<ChatTraceMetadataRow> {
  const result = await pool.query<ChatTraceMetadataRow>(
    `SELECT
       strategy,
       fallback_reason AS "fallbackReason",
       rounds,
       stop_reason AS "stopReason",
       reply_status AS "replyStatus"
     FROM persona_chat_traces
     WHERE id = $1`,
    [traceId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error(`Missing Persona Chat trace '${traceId}'.`);
  }

  return row;
}

// Lists persisted tool calls in the exact order stored by persona_chat_traces.tool_call_trace_ids.
async function listChatTraceToolCalls(traceId: string): Promise<ChatTraceToolCallRow[]> {
  const result = await pool.query<ChatTraceToolCallRow>(
    `SELECT
       tool_call.tool_name AS "toolName",
       tool_call.tool_kind AS "toolKind",
       tool_call.status,
       tool_call.output_summary AS "outputSummary"
     FROM persona_chat_traces trace
     CROSS JOIN LATERAL jsonb_array_elements_text(trace.tool_call_trace_ids) WITH ORDINALITY AS ordered(tool_call_id, position)
     JOIN persona_chat_tool_calls tool_call ON tool_call.id = ordered.tool_call_id
     WHERE trace.id = $1
     ORDER BY ordered.position ASC`,
    [traceId]
  );

  return result.rows;
}

// Reads profile block ids stored on the saved Persona Chat trace.
async function getChatTraceProfileBlockIds(traceId: string): Promise<string[]> {
  const result = await pool.query<{ usedProfileBlockIds: unknown }>(
    `SELECT used_profile_block_ids AS "usedProfileBlockIds"
     FROM persona_chat_traces
     WHERE id = $1`,
    [traceId]
  );
  const value = result.rows[0]?.usedProfileBlockIds;
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

// Counts target profile blocks so rejected LangChain tool calls can prove no write side effects.
async function countTargetProfileBlocks(targetRoleId: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM persona_profile_blocks WHERE workspace_id = 'workspace_test' AND target_role_id = $1",
    [targetRoleId]
  );

  return result.rows[0]?.count ?? 0;
}

// Counts Persona Agent replies for idempotency and fallback assertions.
async function countPersonaReplies(sessionId: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM persona_chat_messages WHERE session_id = $1 AND sender = 'assistant' AND channel = 'chat'",
    [sessionId]
  );

  return result.rows[0]?.count ?? 0;
}

// Lists the trace-channel retrieval-loop message rows for a session in stored turn order.
async function listTraceChannelMessages(
  sessionId: string
): Promise<Array<{ id: string; sender: string; channel: string; contentKind: string; turnIndex: number; traceId: string | null }>> {
  const result = await pool.query<{ id: string; sender: string; channel: string; contentKind: string; turnIndex: number; traceId: string | null }>(
    `SELECT id, sender, channel, content_kind AS "contentKind", turn_index AS "turnIndex", trace_id AS "traceId"
     FROM persona_chat_messages
     WHERE session_id = $1 AND channel = 'trace'
     ORDER BY created_at ASC, turn_index ASC, id ASC`,
    [sessionId]
  );

  return result.rows;
}

// Requires a trace id from an orchestrator result before DB lookup assertions.
function requireTraceId(traceId: string | undefined): string {
  if (traceId === undefined) {
    throw new Error("Expected Persona Chat orchestrator result to include traceId.");
  }

  return traceId;
}

// Requires an optional fixture value to be present for a specific integration path.
function requireScopeValue(value: string | undefined): string {
  if (value === undefined) {
    throw new Error("Expected LangChain chat test scope value to be present.");
  }

  return value;
}

// Computes a stable SHA-256 hex digest for generated profile block fixtures.
function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// Creates a chat session whose target role has an active PersonaDocument head so user messages enqueue replies.
async function createChatReplyStatusScope(): Promise<{ sessionId: string; personaTargetRoleId: string }> {
  const suffix = randomUUID().slice(0, 8);
  const targetRoleId = `role_reply_status_${suffix}`;
  const commitId = `commit_reply_status_${suffix}`;
  await pool.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class) VALUES ($1, 'workspace_test', $2, '[]'::jsonb, 'target')",
    [targetRoleId, `Reply Status Target ${suffix}`]
  );
  await pool.query(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, trigger, source_manifest_hash, profile_document_hash)
     VALUES ($1, 'workspace_test', $2, 1, 'conversation_profile_merge', $3, $4)`,
    [commitId, targetRoleId, `source_${suffix}`, `document_${suffix}`]
  );
  await pool.query("INSERT INTO persona_heads (workspace_id, target_role_id, active_commit_id) VALUES ('workspace_test', $1, $2)", [
    targetRoleId,
    commitId
  ]);
  const chatRepository = new PersonaChatTraceRepository(pool);
  const session = await chatRepository.startPersonaChatSession({
    workspaceId: "workspace_test",
    targetRoleId,
    title: "Reply status scope"
  });

  return { sessionId: session.id, personaTargetRoleId: targetRoleId };
}

// Builds a minimal BullMQ job double for failure handler unit tests.
function fakeFailedJob(input: { attemptsMade: number; attempts?: number }): Job {
  return {
    id: "job_fake_failure",
    name: "start_profile_build",
    data: { workspaceId: "workspace_test", profileBuildRunId: "run_fake_failure" },
    attemptsMade: input.attemptsMade,
    opts: { attempts: input.attempts ?? 3 }
  } as unknown as Job;
}

// Polls a condition until true or the timeout elapses.
async function waitForCondition(condition: () => boolean, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("Timed out waiting for condition");
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// Creates an external provider boundary fake that returns one scope-backed accepted signal.
interface SectionProviderFake extends ProfileExtractionProvider {
  callCount(): number;
  sectionCallCount(section: string): number;
}

// Reads the loop-pinned section back out of the appended per-section guidance text.
function sectionFromRequestGuidance(providerInput: Record<string, unknown>): string {
  const guidance = String(providerInput.sectionGuidance ?? "");
  const match = /Section = (\w+)/.exec(guidance);
  if (match?.[1] === undefined) {
    throw new Error("Extraction request is missing the appended per-section guidance.");
  }

  return match[1];
}

// Builds a per-section emit response echoing the pinned section (the B4 provider output shape).
// Tallies provider_traces parse_status values into a count map so assertions stay order-independent
// under the 094 slice 1 concurrent five-domain fan-out (row order is no longer deterministic).
function countParseStatuses(rows: ReadonlyArray<{ parse_status: string }>): Record<string, number> {
  return rows.reduce<Record<string, number>>((acc, row) => {
    acc[row.parse_status] = (acc[row.parse_status] ?? 0) + 1;
    return acc;
  }, {});
}

function sectionEmitResponse(section: string, body: Record<string, unknown>): ProfileExtractionProviderResponse {
  return {
    responseId: `resp_${section}`,
    modelRef: "model.test",
    parsedJson: { section, ...body },
    outputTextLength: 120,
    redactedResponse: { responseId: `resp_${section}`, outputTextLength: 120 },
    tokenUsage: { total_tokens: 42 },
    latencyMs: 25
  };
}

// Creates an external provider boundary fake answering all five section calls; behavior is a map of
// section → responder, defaulting to a well-formed noEvidence emit for unlisted sections.
function sectionProviderFake(
  expectedRunId: string,
  behavior: Record<string, (request: { providerInput: Record<string, unknown> }, attempt: number) => ProfileExtractionProviderResponse>
): SectionProviderFake {
  let calls = 0;
  const perSection = new Map<string, number>();

  return {
    callCount: () => calls,
    sectionCallCount: (section: string) => perSection.get(section) ?? 0,
    generateProfileExtraction: async (request) => {
      calls += 1;
      expect(request.jsonSchemaId).toBe("schema.profile.extract.section_signals.emit.input.v1");
      expect(request.providerInput.profileBuildRunId).toBe(expectedRunId);
      const section = sectionFromRequestGuidance(request.providerInput);
      const attempt = (perSection.get(section) ?? 0) + 1;
      perSection.set(section, attempt);
      const responder = behavior[section];
      if (responder !== undefined) {
        return responder({ providerInput: request.providerInput }, attempt);
      }

      return sectionEmitResponse(section, {
        noEvidence: true,
        noEvidenceReason: "No evidence for this domain in the fixture conversation."
      });
    }
  };
}

// Creates the accepted-signal fake: dialogue_style emits one verifiable signal, other domains empty.
function providerReturningAcceptedSignal(expectedRunId: string): SectionProviderFake {
  return sectionProviderFake(expectedRunId, {
    dialogue_style: (request) => {
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string; text: string }>;
      const targetRoleId = targetRoles[0]?.id;
      const message = messages[0];
      if (targetRoleId === undefined || message === undefined) {
        throw new Error("Expected extraction request to include target role and message scope.");
      }

      return sectionEmitResponse("dialogue_style", {
        signals: [
          {
            targetRoleHint: targetRoleId,
            observations: [
              {
                claim: "Target prefers concise replies.",
                evidencePointers: [{ messageId: message.messageId, quote: message.text }]
              }
            ]
          }
        ]
      });
    }
  });
}

// Creates the rejected-signal fake: dialogue_style's only candidate fails backend quote verification.
function providerReturningRejectedSignal(expectedRunId: string): SectionProviderFake {
  return sectionProviderFake(expectedRunId, {
    dialogue_style: (request) => {
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string }>;
      const targetRoleId = targetRoles[0]?.id;
      const message = messages[0];
      if (targetRoleId === undefined || message === undefined) {
        throw new Error("Expected rejected extraction request to include target role and message scope.");
      }

      return sectionEmitResponse("dialogue_style", {
        signals: [
          {
            targetRoleHint: targetRoleId,
            observations: [
              {
                claim: "Target prefers unsupported replies.",
                evidencePointers: [{ messageId: message.messageId, quote: "not in canonical text" }]
              }
            ]
          }
        ]
      });
    }
  });
}

// Workspace single-flight backstop (profile_build_runs_workspace_single_flight_idx) allows at most one
// queued/running run per workspace. Suite cases share workspace_test and some leave a run in-flight, so
// every build-run seed cancels any survivor first to guarantee a clean slot before starting a fresh run.
async function terminateWorkspaceInFlightProfileBuildRuns(): Promise<void> {
  await pool.query(
    "UPDATE profile_build_runs SET status = 'cancelled', updated_at = now() WHERE workspace_id = $1 AND status IN ('queued','running')",
    ["workspace_test"]
  );
}

// Creates a ready profile build run using source import and role binding repositories.
async function createReadyProfileBuildRun(): ReturnType<ProfileBuildRepository["startProfileBuild"]> {
  await terminateWorkspaceInFlightProfileBuildRuns();
  const suffix = randomUUID().slice(0, 8);
  const sourceRepository = new SourceImportRepository(pool);
  const roleRepository = new RoleRepository(pool);
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const source = await sourceRepository.persistImportedSource({
    workspaceId: "workspace_test",
    sourceKind: "uploaded_conversation",
    filename: `worker-profile-build-${suffix}.jsonl`,
    rawTextHash: `sha256:worker-profile-build-${suffix}`,
    storageUri: `artifact://local/workspaces/workspace_test/sources/worker-profile-build-${suffix}.jsonl`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl" },
    speakers: [
      { sourceSpeakerLabel: `Speaker A ${suffix}`, sampleText: "A sample", messageCount: 1 },
      { sourceSpeakerLabel: `Speaker B ${suffix}`, sampleText: "B sample", messageCount: 1 },
      { sourceSpeakerLabel: `Speaker C ${suffix}`, sampleText: "C sample", messageCount: 1 }
    ],
    messages: [
      {
        sourceMessageId: `m1-${suffix}`,
        orderIndex: 0,
        sourceSpeakerLabel: `Speaker A ${suffix}`,
        text: "A sample",
        replyTo: [],
        sourceSpan: { lineNumber: 1 },
        parserQuality: "normalized",
        messageType: "human_message"
      },
      {
        sourceMessageId: `m2-${suffix}`,
        orderIndex: 1,
        sourceSpeakerLabel: `Speaker B ${suffix}`,
        text: "B sample",
        replyTo: [],
        sourceSpan: { lineNumber: 2 },
        parserQuality: "normalized",
        messageType: "human_message"
      },
      {
        sourceMessageId: `m3-${suffix}`,
        orderIndex: 2,
        sourceSpeakerLabel: `Speaker C ${suffix}`,
        text: "C sample",
        replyTo: [],
        sourceSpan: { lineNumber: 3 },
        parserQuality: "normalized",
        messageType: "human_message"
      }
    ],
    importQualityReport: {
      format: "canonical_jsonl",
      status: "parsed",
      messageCount: 3,
      speakerCount: 3,
      warnings: []
    }
  });
  const speakers = await roleRepository.listSourceSpeakers("workspace_test", source.sourceDocument.id);
  const targetRole = await roleRepository.createWorkspaceRole({
    workspaceId: "workspace_test",
    displayName: `Target ${suffix}`,
    profileClass: "target"
  });
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: "workspace_test",
    displayName: `Context ${suffix}`,
    profileClass: "context"
  });
  for (const draft of [
    { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker A ${suffix}`), request: { decision: "bind_existing_target", roleId: targetRole.id } as const },
    { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker B ${suffix}`), request: { decision: "bind_existing_context", roleId: contextRole.id } as const },
    { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker C ${suffix}`), request: { decision: "other" } as const }
  ]) {
    await roleRepository.saveSpeakerBindingDraft({
      workspaceId: "workspace_test",
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: draft.sourceSpeakerId,
      request: draft.request
    });
  }
  await roleRepository.commitSourceSpeakerBindings({
    workspaceId: "workspace_test",
    sourceDocumentId: source.sourceDocument.id
  });

  return profileBuildRepository.startProfileBuild({
    workspaceId: "workspace_test",
    sourceDocumentIds: [source.sourceDocument.id],
    targetRoleIds: [targetRole.id],
    contextRoleIds: [contextRole.id],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
}

// Creates two sources with colliding source-local message ids and a queued two-source build run.
async function createReadyTwoSourceProfileBuildRun(): ReturnType<ProfileBuildRepository["startProfileBuild"]> {
  await terminateWorkspaceInFlightProfileBuildRuns();
  const suffix = randomUUID().slice(0, 8);
  const sourceRepository = new SourceImportRepository(pool);
  const roleRepository = new RoleRepository(pool);
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const sourceDocumentIds: string[] = [];
  for (const part of ["first", "second"] as const) {
    const source = await sourceRepository.persistImportedSource({
      workspaceId: "workspace_test",
      sourceKind: "uploaded_conversation",
      filename: `worker-multi-${part}-${suffix}.jsonl`,
      rawTextHash: `sha256:worker-multi-${part}-${suffix}`,
      storageUri: `artifact://local/workspaces/workspace_test/sources/worker-multi-${part}-${suffix}.jsonl`,
      retentionPolicy: "discard_after_successful_merge",
      parseStatus: "parsed",
      lifecycleStatus: "staged",
      sourceManifest: { format: "canonical_jsonl" },
      speakers: [
        { sourceSpeakerLabel: `Speaker A ${suffix}`, sampleText: `A ${part} sample`, messageCount: 1 },
        { sourceSpeakerLabel: `Speaker B ${suffix}`, sampleText: `B ${part} sample`, messageCount: 1 },
        { sourceSpeakerLabel: `Speaker C ${suffix}`, sampleText: `C ${part} sample`, messageCount: 1 }
      ],
      messages: [
        {
          sourceMessageId: `m1-${suffix}`,
          orderIndex: 0,
          sourceSpeakerLabel: `Speaker A ${suffix}`,
          text: `A ${part} sample`,
          replyTo: [],
          sourceSpan: { lineNumber: 1 },
          parserQuality: "normalized",
          messageType: "human_message"
        },
        {
          sourceMessageId: `m2-${suffix}`,
          orderIndex: 1,
          sourceSpeakerLabel: `Speaker B ${suffix}`,
          text: `B ${part} sample`,
          replyTo: [],
          sourceSpan: { lineNumber: 2 },
          parserQuality: "normalized",
          messageType: "human_message"
        },
        {
          sourceMessageId: `m3-${suffix}`,
          orderIndex: 2,
          sourceSpeakerLabel: `Speaker C ${suffix}`,
          text: `C ${part} sample`,
          replyTo: [],
          sourceSpan: { lineNumber: 3 },
          parserQuality: "normalized",
          messageType: "human_message"
        }
      ],
      importQualityReport: {
        format: "canonical_jsonl",
        status: "parsed",
        messageCount: 3,
        speakerCount: 3,
        warnings: []
      }
    });
    sourceDocumentIds.push(source.sourceDocument.id);
  }
  const targetRole = await roleRepository.createWorkspaceRole({
    workspaceId: "workspace_test",
    displayName: `Multi Target ${suffix}`,
    profileClass: "target"
  });
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: "workspace_test",
    displayName: `Multi Context ${suffix}`,
    profileClass: "context"
  });
  for (const sourceDocumentId of sourceDocumentIds) {
    const speakers = await roleRepository.listSourceSpeakers("workspace_test", sourceDocumentId);
    for (const draft of [
      { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker A ${suffix}`), request: { decision: "bind_existing_target", roleId: targetRole.id } as const },
      { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker B ${suffix}`), request: { decision: "bind_existing_context", roleId: contextRole.id } as const },
      { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker C ${suffix}`), request: { decision: "other" } as const }
    ]) {
      await roleRepository.saveSpeakerBindingDraft({
        workspaceId: "workspace_test",
        sourceDocumentId,
        sourceSpeakerId: draft.sourceSpeakerId,
        request: draft.request
      });
    }
    await roleRepository.commitSourceSpeakerBindings({ workspaceId: "workspace_test", sourceDocumentId });
  }

  return profileBuildRepository.startProfileBuild({
    workspaceId: "workspace_test",
    sourceDocumentIds,
    targetRoleIds: [targetRole.id],
    contextRoleIds: [contextRole.id],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
}

// Creates a second source in the same workspace bound to existing target/context roles and starts a
// second build over them, so a carry-forward build can layer onto the first build's persona document.
async function createProfileBuildForExistingRoles(targetRoleId: string, contextRoleId: string): ReturnType<ProfileBuildRepository["startProfileBuild"]> {
  await terminateWorkspaceInFlightProfileBuildRuns();
  const suffix = randomUUID().slice(0, 8);
  const sourceRepository = new SourceImportRepository(pool);
  const roleRepository = new RoleRepository(pool);
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const source = await sourceRepository.persistImportedSource({
    workspaceId: "workspace_test",
    sourceKind: "uploaded_conversation",
    filename: `worker-carry-${suffix}.jsonl`,
    rawTextHash: `sha256:worker-carry-${suffix}`,
    storageUri: `artifact://local/workspaces/workspace_test/sources/worker-carry-${suffix}.jsonl`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl" },
    speakers: [
      { sourceSpeakerLabel: `Speaker A ${suffix}`, sampleText: "A carry sample", messageCount: 1 },
      { sourceSpeakerLabel: `Speaker B ${suffix}`, sampleText: "B carry sample", messageCount: 1 },
      { sourceSpeakerLabel: `Speaker C ${suffix}`, sampleText: "C carry sample", messageCount: 1 }
    ],
    messages: [
      { sourceMessageId: `m1-${suffix}`, orderIndex: 0, sourceSpeakerLabel: `Speaker A ${suffix}`, text: "A carry sample", replyTo: [], sourceSpan: { lineNumber: 1 }, parserQuality: "normalized", messageType: "human_message" },
      { sourceMessageId: `m2-${suffix}`, orderIndex: 1, sourceSpeakerLabel: `Speaker B ${suffix}`, text: "B carry sample", replyTo: [], sourceSpan: { lineNumber: 2 }, parserQuality: "normalized", messageType: "human_message" },
      { sourceMessageId: `m3-${suffix}`, orderIndex: 2, sourceSpeakerLabel: `Speaker C ${suffix}`, text: "C carry sample", replyTo: [], sourceSpan: { lineNumber: 3 }, parserQuality: "normalized", messageType: "human_message" }
    ],
    importQualityReport: { format: "canonical_jsonl", status: "parsed", messageCount: 3, speakerCount: 3, warnings: [] }
  });
  const speakers = await roleRepository.listSourceSpeakers("workspace_test", source.sourceDocument.id);
  for (const draft of [
    { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker A ${suffix}`), request: { decision: "bind_existing_target", roleId: targetRoleId } as const },
    { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker B ${suffix}`), request: { decision: "bind_existing_context", roleId: contextRoleId } as const },
    { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker C ${suffix}`), request: { decision: "other" } as const }
  ]) {
    await roleRepository.saveSpeakerBindingDraft({
      workspaceId: "workspace_test",
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: draft.sourceSpeakerId,
      request: draft.request
    });
  }
  await roleRepository.commitSourceSpeakerBindings({ workspaceId: "workspace_test", sourceDocumentId: source.sourceDocument.id });

  return profileBuildRepository.startProfileBuild({
    workspaceId: "workspace_test",
    sourceDocumentIds: [source.sourceDocument.id],
    targetRoleIds: [targetRoleId],
    contextRoleIds: [contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
}

// Reads the head persona document's carried sections for a target role for byte-identical carry assertions.
async function readHeadDocumentSections(targetRoleId: string): Promise<{
  personaCommitId: string;
  topicMemories: unknown;
  relationshipMemories: unknown;
}> {
  const result = await pool.query<{ personaCommitId: string; topicMemories: unknown; relationshipMemories: unknown }>(
    `SELECT pd.persona_commit_id AS "personaCommitId",
            pd.topic_memories AS "topicMemories",
            pd.relationship_memories AS "relationshipMemories"
       FROM persona_documents pd
       JOIN persona_heads ph
         ON ph.workspace_id = pd.workspace_id
        AND ph.target_role_id = pd.target_role_id
        AND ph.active_commit_id = pd.persona_commit_id
      WHERE pd.workspace_id = 'workspace_test' AND pd.target_role_id = $1`,
    [targetRoleId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error(`Missing head persona document for role '${targetRoleId}'.`);
  }
  return { personaCommitId: row.personaCommitId, topicMemories: row.topicMemories, relationshipMemories: row.relationshipMemories };
}

interface ReadyAgentChatImportScope {
  userRoleId: string;
  personaTargetRoleId: string;
  sessionId: string;
}

// Creates a persisted Persona Chat session ready for worker transcript import.
async function createReadyAgentChatImportScope(): Promise<ReadyAgentChatImportScope> {
  // The transcript import creates a queued profile build run, so clear any in-flight survivor first
  // to satisfy the workspace single-flight constraint before the handler inserts a new run.
  await terminateWorkspaceInFlightProfileBuildRuns();
  const suffix = randomUUID().slice(0, 8);
  const roleRepository = new RoleRepository(pool);
  const chatRepository = new PersonaChatTraceRepository(pool);
  const userRole = await roleRepository.createWorkspaceRole({
    workspaceId: "workspace_test",
    displayName: `Worker User ${suffix}`,
    aliases: [],
    profileClass: "target"
  });
  const personaTargetRole = await roleRepository.createWorkspaceRole({
    workspaceId: "workspace_test",
    displayName: `Worker Persona ${suffix}`,
    aliases: [],
    profileClass: "target"
  });
  const session = await chatRepository.startPersonaChatSession({
    workspaceId: "workspace_test",
    targetRoleId: personaTargetRole.id,
    title: "Worker import candidate"
  });
  await chatRepository.recordPersonaChatTurn({
    workspaceId: "workspace_test",
    sessionId: session.id,
    userMessageText: "Please remember that I prefer explicit plans.",
    personaMessageText: "That belongs to your profile, not the simulated target profile.",
    targetRoleIds: [personaTargetRole.id],
    usedPersonaCommitIds: [],
    usedProfileBlockIds: [],
    replyStatus: "answered",
    promptVersion: "prompt.persona.reply.generate.v1",
    policyVersion: "persona-memory-v10-p0",
    toolCalls: [
      {
        toolName: "assess_persona_reply_status",
        toolKind: "reply_status",
        inputSummary: { profileBlockIds: [] },
        outputSummary: { status: "answered", reasonCode: "ok_profile_context" },
        status: "succeeded"
      }
    ]
  });

  return { userRoleId: userRole.id, personaTargetRoleId: personaTargetRole.id, sessionId: session.id };
}

// Finds a worker test source speaker by label.
function findWorkerSpeakerId(speakers: Array<{ id: string; sourceSpeakerLabel: string }>, label: string): string {
  const speaker = speakers.find((item) => item.sourceSpeakerLabel === label);
  if (speaker === undefined) {
    throw new Error(`Missing source speaker '${label}'.`);
  }

  return speaker.id;
}

// Counts profile build step rows for terminal-skip no-write assertions.
async function countRunSteps(profileBuildRunId: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM profile_build_steps WHERE profile_build_run_id = $1",
    [profileBuildRunId]
  );

  return result.rows[0]?.count ?? 0;
}

// Counts workflow tool-call rows for terminal-skip no-write assertions.
async function countRunToolCalls(profileBuildRunId: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM workflow_tool_calls WHERE profile_build_run_id = $1",
    [profileBuildRunId]
  );

  return result.rows[0]?.count ?? 0;
}

// Counts product-memory rows that the extraction service must not create.
async function countWorkerProductMemoryRows(profileBuildRunId: string): Promise<{
  evidenceRefs: number;
  observationRecords: number;
  personaDocuments: number;
  personaVersionCommits: number;
  personaHeads: number;
}> {
  const [evidenceRefs, observationRecords, personaDocuments, personaVersionCommits, personaHeads] = await Promise.all([
    pool.query<{ count: number }>(
      `SELECT count(DISTINCT er.id)::int AS count
       FROM evidence_refs er
       JOIN observation_records obs
         ON obs.profile_build_run_id = $1
        AND obs.evidence_ref_ids ? er.id`,
      [profileBuildRunId]
    ),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM observation_records WHERE profile_build_run_id = $1", [
      profileBuildRunId
    ]),
    pool.query<{ count: number }>(
      `SELECT count(DISTINCT pd.id)::int AS count
       FROM persona_documents pd
       JOIN persona_version_commits pvc
         ON pvc.workspace_id = pd.workspace_id
        AND pvc.target_role_id = pd.target_role_id
        AND pvc.id = pd.persona_commit_id
      WHERE pvc.profile_change_summary->>'profileBuildRunId' = $1`,
      [profileBuildRunId]
    ),
    pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM persona_version_commits
      WHERE profile_change_summary->>'profileBuildRunId' = $1`,
      [profileBuildRunId]
    ),
    pool.query<{ count: number }>(
      `SELECT count(DISTINCT ph.target_role_id)::int AS count
       FROM persona_heads ph
       JOIN persona_version_commits pvc
         ON pvc.workspace_id = ph.workspace_id
        AND pvc.target_role_id = ph.target_role_id
        AND pvc.id = ph.active_commit_id
      WHERE pvc.profile_change_summary->>'profileBuildRunId' = $1`,
      [profileBuildRunId]
    )
  ]);

  return {
    evidenceRefs: evidenceRefs.rows[0]?.count ?? 0,
    observationRecords: observationRecords.rows[0]?.count ?? 0,
    personaDocuments: personaDocuments.rows[0]?.count ?? 0,
    personaVersionCommits: personaVersionCommits.rows[0]?.count ?? 0,
    personaHeads: personaHeads.rows[0]?.count ?? 0
  };
}
