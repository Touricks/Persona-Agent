// Integration tests for PersonaMemory v10 Redis/BullMQ outbox and worker runtime foundation.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  queueTaskSchema,
  type QueueTask
} from "@persona-memory/contracts/queue";
import {
  AgentChatTranscriptImportRepository,
  PersonaChatTraceRepository,
  PersonaChatTraceRepositoryError,
  ProfileBuildRepository,
  RoleRepository,
  SourceImportRepository
} from "@persona-memory/db";
import { handleAgentChatTranscriptImportTask } from "./agent-chat-transcript-import-handler";
import { BullMqTaskClient } from "./bullmq-task-client";
import { handleChatResponseTask } from "./chat-response-handler";
import { loadRedisRuntimeConfig } from "./redis-config";
import { buildDeterministicJobId, buildQueueTaskIdempotencyKey } from "./queue-registry";
import { QueueOutboxRepository } from "./outbox-repository";
import { publishPendingOutbox } from "./outbox-publisher";
import { collectWorkerReadiness } from "./readiness";
import { WorkerRunRepository, runWithWorkerRunLog } from "./worker-run-repository";
import { handleProfileBuildTask } from "./profile-build-handler";
import { runProfileExtraction } from "./profile-extraction-service";
import { loadTextProviderConfig, type ProfileExtractionProvider } from "./profile-extraction-provider";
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
      status: "completed",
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
    await repository.insertPendingForTest({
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

  expect(first.started.run.status).toBe("running");
  expect(first.extraction?.step).toMatchObject({ stepName: "extract_profile_patch", status: "succeeded" });
  expect(first.verification?.step).toMatchObject({ stepName: "verify_candidate_signals", status: "succeeded" });
  expect(first.merge?.mergeResults[0]).toMatchObject({ changedSections: ["dialogue_style"], completedNoDelta: false });
  expect(second.started.run.status).toBe("completed");
  expect(second.skippedReason).toBe("trace_already_finalized");
  expect(provider.callCount()).toBe(1);
  expect(toolCallCount.rows[0]?.count).toBe(9);
  expect(runStatus.rows[0]?.status).toBe("completed");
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
  expect(provider.callCount()).toBe(1);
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

test("profile extraction service records parsed provider trace without memory writes", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const provider: ProfileExtractionProvider = {
    // External provider boundary fake for integration tests.
    generateProfileExtraction: async (request) => {
      expect(request.jsonSchemaId).toBe("schema.profile.extract.signal.output.v1");
      expect(request.providerInput.profileBuildRunId).toBe(started.run.id);
      expect(request.maxOutputTokens).toBe(32768);

      return {
        responseId: "resp_test",
        modelRef: "model.test",
        parsedJson: {
          signals: [
            {
              targetRoleHint: "Target",
              section: "dialogue_style",
              observations: [
                {
                  claim: "Target prefers concise replies.",
                  evidencePointers: [{ messageId: "m1", quote: "A sample" }]
                }
              ]
            }
          ]
        },
        outputTextLength: 120,
        redactedResponse: { responseId: "resp_test", outputTextLength: 120 },
        tokenUsage: { total_tokens: 42 },
        latencyMs: 25
      };
    }
  };
  const result = await runProfileExtraction({
    repository: profileBuildRepository,
    provider,
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const traceRows = await pool.query<{ parse_status: string }>(
    "SELECT parse_status FROM provider_traces WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  const memoryCounts = await countWorkerProductMemoryRows(started.run.id);

  expect(result.signalSet.signals).toHaveLength(1);
  expect(result.step).toMatchObject({ stepName: "extract_profile_patch", status: "succeeded" });
  expect(result.workflowToolCall).toMatchObject({ toolName: "extract_profile_patch", status: "succeeded" });
  expect(traceRows.rows.map((row) => row.parse_status)).toEqual(["parsed"]);
  expect(memoryCounts).toEqual({
    evidenceRefs: 0,
    observationRecords: 0,
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0
  });
});

test("profile extraction service rejects invalid provider output and records trace", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const provider: ProfileExtractionProvider = {
    // External provider boundary fake for schema rejection coverage.
    generateProfileExtraction: async () => ({
      responseId: "resp_rejected",
      modelRef: "model.test",
      parsedJson: {
        workspaceId: "workspace_test",
        signals: []
      },
      outputTextLength: 20,
      redactedResponse: { responseId: "resp_rejected", outputTextLength: 20 },
      latencyMs: 10
    })
  };

  await expect(
    runProfileExtraction({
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

  expect(traceRows.rows.map((row) => row.parse_status)).toEqual(["rejected"]);
  expect(memoryCounts.observationRecords).toBe(0);
  expect(memoryCounts.evidenceRefs).toBe(0);
});

test("profile build handler rejects provider schema output without product memory writes", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  const provider: ProfileExtractionProvider = {
    // External provider boundary fake for handler-level schema rejection coverage.
    generateProfileExtraction: async () => ({
      responseId: "resp_handler_rejected",
      modelRef: "model.test",
      parsedJson: {
        workspaceId: "workspace_test",
        signals: []
      },
      outputTextLength: 20,
      redactedResponse: { responseId: "resp_handler_rejected", outputTextLength: 20 },
      latencyMs: 10
    })
  };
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

  expect(traceRows.rows.map((row) => row.parse_status)).toEqual(["rejected"]);
  expect(memoryCounts).toEqual({
    evidenceRefs: 0,
    observationRecords: 0,
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0
  });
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
  expect(traceRows.rows.map((row) => row.parse_status)).toEqual(["failed"]);
});

test("agent chat transcript import handler queues user-owned profile build", async () => {
  const importRepository = new AgentChatTranscriptImportRepository(pool);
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

// Creates an external provider boundary fake that returns one scope-backed accepted signal.
function providerReturningAcceptedSignal(expectedRunId: string): ProfileExtractionProvider & { callCount(): number } {
  let calls = 0;

  return {
    callCount: () => calls,
    generateProfileExtraction: async (request) => {
      calls += 1;
      expect(request.jsonSchemaId).toBe("schema.profile.extract.signal.output.v1");
      expect(request.providerInput.profileBuildRunId).toBe(expectedRunId);
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string; text: string }>;
      const targetRoleId = targetRoles[0]?.id;
      const message = messages[0];
      if (targetRoleId === undefined || message === undefined) {
        throw new Error("Expected extraction request to include target role and message scope.");
      }

      return {
        responseId: "resp_orchestrated",
        modelRef: "model.test",
        parsedJson: {
          signals: [
            {
              targetRoleHint: targetRoleId,
              section: "dialogue_style",
              observations: [
                {
                  claim: "Target prefers concise replies.",
                  evidencePointers: [{ messageId: message.messageId, quote: message.text }]
                }
              ]
            }
          ]
        },
        outputTextLength: 120,
        redactedResponse: { responseId: "resp_orchestrated", outputTextLength: 120 },
        tokenUsage: { total_tokens: 42 },
        latencyMs: 25
      };
    }
  };
}

// Creates an external provider boundary fake whose candidate fails backend quote verification.
function providerReturningRejectedSignal(expectedRunId: string): ProfileExtractionProvider & { callCount(): number } {
  let calls = 0;

  return {
    callCount: () => calls,
    generateProfileExtraction: async (request) => {
      calls += 1;
      expect(request.providerInput.profileBuildRunId).toBe(expectedRunId);
      const targetRoles = request.providerInput.targetRoles as Array<{ id: string }>;
      const messages = request.providerInput.messages as Array<{ messageId: string }>;
      const targetRoleId = targetRoles[0]?.id;
      const message = messages[0];
      if (targetRoleId === undefined || message === undefined) {
        throw new Error("Expected rejected extraction request to include target role and message scope.");
      }

      return {
        responseId: "resp_orchestrated_rejected",
        modelRef: "model.test",
        parsedJson: {
          signals: [
            {
              targetRoleHint: targetRoleId,
              section: "dialogue_style",
              observations: [
                {
                  claim: "Target prefers unsupported replies.",
                  evidencePointers: [{ messageId: message.messageId, quote: "not in canonical text" }]
                }
              ]
            }
          ]
        },
        outputTextLength: 120,
        redactedResponse: { responseId: "resp_orchestrated_rejected", outputTextLength: 120 },
        tokenUsage: { total_tokens: 42 },
        latencyMs: 25
      };
    }
  };
}

// Creates a ready profile build run using source import and role binding repositories.
async function createReadyProfileBuildRun(): ReturnType<ProfileBuildRepository["startProfileBuild"]> {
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
  await roleRepository.commitSourceSpeakerBindings({
    workspaceId: "workspace_test",
    sourceDocumentId: source.sourceDocument.id,
    decisions: [
      { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker A ${suffix}`), decision: "bind_existing_target", roleId: targetRole.id },
      { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker B ${suffix}`), decision: "bind_existing_context", roleId: contextRole.id },
      { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker C ${suffix}`), decision: "other" }
    ]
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

interface ReadyAgentChatImportScope {
  userRoleId: string;
  personaTargetRoleId: string;
  sessionId: string;
}

// Creates a persisted Persona Chat session ready for worker transcript import.
async function createReadyAgentChatImportScope(): Promise<ReadyAgentChatImportScope> {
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
