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
  ProfileBuildRepository,
  RoleRepository,
  SourceImportRepository
} from "@persona-memory/db";
import { handleAgentChatTranscriptImportTask } from "./agent-chat-transcript-import-handler";
import { BullMqTaskClient } from "./bullmq-task-client";
import { loadRedisRuntimeConfig } from "./redis-config";
import { buildDeterministicJobId, buildQueueTaskIdempotencyKey } from "./queue-registry";
import { QueueOutboxRepository } from "./outbox-repository";
import { publishPendingOutbox } from "./outbox-publisher";
import { collectWorkerReadiness } from "./readiness";
import { WorkerRunRepository, runWithWorkerRunLog } from "./worker-run-repository";
import { handleProfileBuildTask } from "./profile-build-handler";
import { runProfileExtraction } from "./profile-extraction-service";
import type { ProfileExtractionProvider } from "./profile-extraction-provider";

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

test("profile build handler marks skeleton state idempotently", async () => {
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const started = await createReadyProfileBuildRun();
  const task = queueTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId: started.run.id
    }
  });

  const first = await handleProfileBuildTask({ repository: profileBuildRepository, task });
  const second = await handleProfileBuildTask({ repository: profileBuildRepository, task });
  const toolCallCount = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM workflow_tool_calls WHERE profile_build_run_id = $1",
    [started.run.id]
  );

  expect(first.run.status).toBe("running");
  expect(second.run.status).toBe("running");
  expect(first.workflowToolCalls).toHaveLength(7);
  expect(second.workflowToolCalls).toHaveLength(7);
  expect(toolCallCount.rows[0]?.count).toBe(7);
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
    aliases: [],
    profileClass: "target"
  });
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: "workspace_test",
    displayName: `Context ${suffix}`,
    aliases: [],
    profileClass: "context"
  });
  const otherRole = await roleRepository.createWorkspaceRole({
    workspaceId: "workspace_test",
    displayName: `Other ${suffix}`,
    aliases: [],
    profileClass: "other"
  });

  await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: "workspace_test",
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker A ${suffix}`),
    action: "bind_existing",
    workspaceRoleId: targetRole.id
  });
  await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: "workspace_test",
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker B ${suffix}`),
    action: "bind_existing",
    workspaceRoleId: contextRole.id
  });
  await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: "workspace_test",
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: findWorkerSpeakerId(speakers, `Speaker C ${suffix}`),
    action: "bind_existing",
    workspaceRoleId: otherRole.id
  });

  return profileBuildRepository.startProfileBuild({
    workspaceId: "workspace_test",
    sourceDocumentIds: [source.sourceDocument.id],
    targetRoleIds: [targetRole.id],
    contextRoleIds: [contextRole.id],
    otherRoleIds: [otherRole.id],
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
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM evidence_refs"),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM observation_records WHERE profile_build_run_id = $1", [
      profileBuildRunId
    ]),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_documents"),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_version_commits"),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_heads")
  ]);

  return {
    evidenceRefs: evidenceRefs.rows[0]?.count ?? 0,
    observationRecords: observationRecords.rows[0]?.count ?? 0,
    personaDocuments: personaDocuments.rows[0]?.count ?? 0,
    personaVersionCommits: personaVersionCommits.rows[0]?.count ?? 0,
    personaHeads: personaHeads.rows[0]?.count ?? 0
  };
}
