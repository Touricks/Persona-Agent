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
  SourceImportRepository
} from "@persona-memory/db";
import {
  PersonaChatOrchestrator,
  type PersonaChatFinalReplyProvider,
  type PersonaChatLangChainModel
} from "@persona-memory/deepagent-runtime";
import { handleAgentChatTranscriptImportTask } from "./agent-chat-transcript-import-handler";
import { BullMqTaskClient } from "./bullmq-task-client";
import { handleChatResponseTask } from "./chat-response-handler";
import { assertLangChainTracingDisabled, loadPersonaChatRuntime } from "./dev-worker";
import { loadRedisRuntimeConfig } from "./redis-config";
import { buildDeterministicJobId, buildQueueTaskIdempotencyKey } from "./queue-registry";
import { QueueOutboxRepository } from "./outbox-repository";
import { publishPendingOutbox } from "./outbox-publisher";
import { collectWorkerReadiness } from "./readiness";
import { WorkerRunRepository, runWithWorkerRunLog } from "./worker-run-repository";
import { createQueueWorker, exhaustionFailureCode, handleWorkerJobFailure, wrapWorkerErrorForRetry, type JobExhaustionInput } from "./worker-runtime";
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

test("persona chat worker runtime defaults to langchain and keeps fixed kill switch", () => {
  expect(loadPersonaChatRuntime({})).toBe("langchain");
  expect(loadPersonaChatRuntime({ PERSONA_CHAT_RUNTIME: "fixed" })).toBe("fixed");
  expect(loadPersonaChatRuntime({ PERSONA_CHAT_RUNTIME: "langchain" })).toBe("langchain");
  expect(() => loadPersonaChatRuntime({ PERSONA_CHAT_RUNTIME: "other" })).toThrow(/Invalid PERSONA_CHAT_RUNTIME/);
  expect(() => assertLangChainTracingDisabled({ LANGCHAIN_TRACING_V2: "true" })).toThrow(/must be unset/);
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

test("multi-source extraction qualifies message ids and verification accepts echoed references", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyTwoSourceProfileBuildRun();
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const provider: ProfileExtractionProvider = {
    // External provider boundary fake asserting qualified ids and echoing one second-source reference.
    generateProfileExtraction: async (request) => {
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

      return {
        responseId: "resp_multisource",
        modelRef: "model.test",
        parsedJson: {
          signals: [
            {
              targetRoleHint: targetRoleId,
              section: "role_profile",
              observations: [
                {
                  claim: "Target states a second-source fact.",
                  evidencePointers: [{ messageId: secondSourceMessage.messageId, quote: secondSourceMessage.text }]
                }
              ]
            }
          ]
        },
        outputTextLength: 140,
        redactedResponse: { responseId: "resp_multisource", outputTextLength: 140 },
        tokenUsage: { total_tokens: 60 },
        latencyMs: 20
      };
    }
  };
  const extraction = await runProfileExtraction({
    repository: profileBuildRepository,
    provider,
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id
  });
  const verification = await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: "workspace_test",
    profileBuildRunId: started.run.id,
    signalSet: extraction.signalSet
  });

  expect(verification.candidateDetail.summaries).toContainEqual(
    expect.objectContaining({ section: "role_profile", totalCount: 1, acceptedCount: 1, rejectedCount: 0 })
  );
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
    `INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, text, reply_status, trace_id)
     VALUES ($1, $2, $3, 'persona_agent', 'Persona reply.', 'answered', $4)`,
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
    personaChatToolCall("get_role_profile_block", {
      workspaceId: "workspace_test",
      roleId: scope.targetRoleId,
      personaCommitId: scope.commitId,
      section: "role_profile"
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
  const second = await orchestrator.generateReply({
    workspaceId: "workspace_test",
    sessionId: scope.sessionId,
    userMessageId: scope.userMessageId
  });

  expect(first).toMatchObject({ status: "completed", replyStatus: "answered" });
  expect(trace).toMatchObject({
    strategy: "langchain",
    fallbackReason: null,
    rounds: 2,
    stopReason: "completed",
    replyStatus: "answered"
  });
  expect(toolNames).toEqual([
    "get_role_profile_block",
    "emit_persona_reply_signals",
    "assess_persona_reply_status",
    "generate_persona_reply"
  ]);
  expect(toolNames.indexOf("assess_persona_reply_status")).toBeLessThan(toolNames.indexOf("generate_persona_reply"));
  expect(toolCalls[0]).toMatchObject({ toolKind: "profile_read", status: "succeeded" });
  expect(second).toMatchObject({ status: "already_completed", traceId: first.traceId });
  await expect(countPersonaReplies(scope.sessionId)).resolves.toBe(1);
  expect(provider.generatePersonaReply).toHaveBeenCalledTimes(1);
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
  expect(toolCalls[0]).toMatchObject({
    toolName: "merge_profile_patch",
    toolKind: "workflow_control",
    status: "rejected"
  });
  await expect(countTargetProfileBlocks(scope.targetRoleId)).resolves.toBe(beforeProfileBlocks);
});

test("langchain runtime records zod tool argument rejection before signals/status evaluation", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("I need more profile memory before answering.");
  const scope = await createLangChainChatRuntimeScope("Answer after a malformed tool request.");
  const model = createScriptedPersonaChatModel([
    personaChatToolCall("get_role_profile_block", {
      workspaceId: "workspace_test",
      roleId: scope.targetRoleId
    }),
    personaChatToolCall("emit_persona_reply_signals", {
      ambiguitySignals: [],
      missingProfileSignals: ["role_profile tool input was rejected"],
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

  expect(trace).toMatchObject({
    strategy: "langchain",
    fallbackReason: null,
    stopReason: "completed",
    replyStatus: "insufficient_profile"
  });
  expect(toolCalls.map((toolCall) => [toolCall.toolName, toolCall.status])).toEqual([
    ["get_role_profile_block", "rejected"],
    ["emit_persona_reply_signals", "succeeded"],
    ["assess_persona_reply_status", "succeeded"],
    ["generate_persona_reply", "succeeded"]
  ]);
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
    "list_workspace_roles",
    "get_role_profile_block",
    "get_role_profile_block",
    "get_role_profile_block",
    "search_topic_profile_block",
    "assess_persona_reply_status",
    "generate_persona_reply"
  ]);
  await expect(countPersonaReplies(scope.sessionId)).resolves.toBe(1);
});

test("langchain runtime records relationship block ids selected by the model", async () => {
  const chatRepository = new PersonaChatTraceRepository(pool);
  const provider = createPersonaChatReplyProvider("Relationship-grounded reply.");
  const scope = await createLangChainChatRuntimeScope("结合李雷和目标角色的协作关系，应该怎么回应？", {
    counterpartDisplayName: "李雷"
  });
  const model = createScriptedPersonaChatModel([
    personaChatToolCall("get_relationship_profile_block", {
      workspaceId: "workspace_test",
      ownerRoleId: scope.targetRoleId,
      counterpartRoleId: requireScopeValue(scope.counterpartRoleId),
      personaCommitId: scope.commitId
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
    "SELECT count(*)::int AS count FROM persona_chat_messages WHERE session_id = $1 AND sender = 'persona_agent'",
    [sessionId]
  );

  return result.rows[0]?.count ?? 0;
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

// Creates two sources with colliding source-local message ids and a queued two-source build run.
async function createReadyTwoSourceProfileBuildRun(): ReturnType<ProfileBuildRepository["startProfileBuild"]> {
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
    await roleRepository.commitSourceSpeakerBindings({
      workspaceId: "workspace_test",
      sourceDocumentId,
      decisions: [
        { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker A ${suffix}`), decision: "bind_existing_target", roleId: targetRole.id },
        { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker B ${suffix}`), decision: "bind_existing_context", roleId: contextRole.id },
        { sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker C ${suffix}`), decision: "other" }
      ]
    });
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
