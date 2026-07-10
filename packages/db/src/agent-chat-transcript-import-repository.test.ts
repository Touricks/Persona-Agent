// Agent Chat transcript import repository tests for user-owned Profile Build workflow updates.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { AgentChatTranscriptImportRepository, AgentChatTranscriptImportRepositoryError } from "./agent-chat-transcript-import-repository";
import { PersonaChatTraceRepository } from "./persona-chat-trace-repository";
import { RoleRepository } from "./role-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_chat_import_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const importRepository = new AgentChatTranscriptImportRepository(pool, {
  chatSessionSummarizer: {
    async summarizeChatSession() {
      return { summaryText: "双方就近况与往昔交换了看法，气氛平和，话题留待下次继续。" };
    }
  }
});
const chatRepository = new PersonaChatTraceRepository(pool);
const roleRepository = new RoleRepository(pool);

interface AgentChatImportFixture {
  workspaceId: string;
  userRoleId: string;
  personaTargetRoleId: string;
  sessionId: string;
}

// Opens an isolated schema for Agent Chat transcript import integration tests.
beforeAll(async () => {
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
});

// Closes the pool and removes the isolated schema.
afterAll(async () => {
  await pool.end();
  await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await bootstrapClient.end();
});

test("imports a chat transcript into user-owned profile build workflow state", async () => {
  await expectChatTranscriptImportQueuesUserOwnedProfileBuild();
});

test("returns existing chat transcript import for duplicate session requests", async () => {
  await expectDuplicateChatTranscriptImportToBeIdempotent();
});

test("rejects imports that would update the simulated target profile", async () => {
  await expectSimulatedTargetImportToRollback();
});

test("maps an in-flight workspace build to a typed single-flight error, not a raw pg 23505", async () => {
  await expectInFlightBuildImportToRejectWithTypedSingleFlight();
});

test("refuses roleplay session deposition at the data layer with zero rows written", async () => {
  const fixture = await createAgentChatImportFixture();
  await pool.query("UPDATE persona_chat_sessions SET interlocutor_mode = 'roleplay' WHERE id = $1", [fixture.sessionId]);

  await expect(
    importRepository.importAgentChatTranscript({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.sessionId,
      allowedUpdateOwnerRoleId: fixture.userRoleId,
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.agent-chat-import.v1"
    })
  ).rejects.toMatchObject({ code: "ROLEPLAY_SESSION_IMPORT_FORBIDDEN" });

  const sourceCount = await pool.query<{ count: string }>(
    `SELECT count(*) AS count FROM source_documents WHERE workspace_id = $1 AND source_kind = 'agent_chat_transcript'`,
    [fixture.workspaceId]
  );
  expect(sourceCount.rows[0]?.count).toBe("0");
  const summaryRow = await pool.query<{ summary: string | null }>("SELECT summary FROM persona_chat_sessions WHERE id = $1", [fixture.sessionId]);
  expect(summaryRow.rows[0]?.summary).toBeNull();
});

test("stores the generated session summary in-transaction and marks persona speech synthetic", async () => {
  const fixture = await createAgentChatImportFixture();
  const result = await importRepository.importAgentChatTranscript({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    allowedUpdateOwnerRoleId: fixture.userRoleId,
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "prompt.agent-chat-import.v1"
  });

  expect(result.sessionSummary).toContain("双方就近况");
  const sessionRow = await pool.query<{ summary: string | null }>("SELECT summary FROM persona_chat_sessions WHERE id = $1", [fixture.sessionId]);
  expect(sessionRow.rows[0]?.summary).toBe(result.sessionSummary);
  // ADR-003 A2: persona speech lands synthetic; user speech human.
  const origins = await pool.query<{ label: string; origin: string }>(
    `SELECT source_speaker_label AS label, origin FROM canonical_conversation_messages
     WHERE source_document_id = $1 ORDER BY order_index ASC`,
    [result.sourceDocument.id]
  );
  expect(origins.rows.filter((row) => row.label === "assistant").every((row) => row.origin === "synthetic")).toBe(true);
  expect(origins.rows.filter((row) => row.label === "user").every((row) => row.origin === "human")).toBe(true);

  // Idempotent replay: summarizer NOT called again, same summary returned.
  const replay = await importRepository.importAgentChatTranscript({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    allowedUpdateOwnerRoleId: fixture.userRoleId,
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "prompt.agent-chat-import.v1"
  });
  expect(replay.sessionSummary).toBe(result.sessionSummary);
});

test("rejects copy-heavy summaries and provider failures with ZERO rows written", async () => {
  const fixture = await createAgentChatImportFixture();
  // Copying summarizer: echoes an original message verbatim (>=8-char run) -> guard rejects.
  const copyingRepository = new AgentChatTranscriptImportRepository(pool, {
    chatSessionSummarizer: {
      async summarizeChatSession(input) {
        return { summaryText: `总结：${input.messages[0]?.text ?? ""}` };
      }
    }
  });
  await expect(
    copyingRepository.importAgentChatTranscript({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.sessionId,
      allowedUpdateOwnerRoleId: fixture.userRoleId,
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.agent-chat-import.v1"
    })
  ).rejects.toMatchObject({ code: "CHAT_SUMMARY_COPY_REJECTED" });

  const failingRepository = new AgentChatTranscriptImportRepository(pool, {
    chatSessionSummarizer: {
      async summarizeChatSession() {
        throw new Error("provider down");
      }
    }
  });
  await expect(
    failingRepository.importAgentChatTranscript({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.sessionId,
      allowedUpdateOwnerRoleId: fixture.userRoleId,
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.agent-chat-import.v1"
    })
  ).rejects.toMatchObject({ code: "CHAT_SUMMARY_GENERATION_FAILED" });

  // ZERO rows written by either failure; summary stays NULL (negative space: only a successful
  // explicit import writes it).
  const sourceCount = await pool.query<{ count: string }>(
    `SELECT count(*) AS count FROM source_documents WHERE workspace_id = $1 AND source_kind = 'agent_chat_transcript'`,
    [fixture.workspaceId]
  );
  expect(sourceCount.rows[0]?.count).toBe("0");
  const sessionRow = await pool.query<{ summary: string | null }>("SELECT summary FROM persona_chat_sessions WHERE id = $1", [fixture.sessionId]);
  expect(sessionRow.rows[0]?.summary).toBeNull();
});

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Verifies import persists source state and queues a profile build for only the user-owned role.
async function expectChatTranscriptImportQueuesUserOwnedProfileBuild(): Promise<void> {
  const fixture = await createAgentChatImportFixture();
  const sourceDocumentId = `source_chat_import_${randomUUID()}`;
  const result = await importRepository.importAgentChatTranscript({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    sourceDocumentId,
    allowedUpdateOwnerRoleId: fixture.userRoleId,
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "prompt.agent-chat-import.v1",
    modelRef: "model.test"
  });
  const sourceRows = await countImportedSourceRows(sourceDocumentId);
  const memoryRows = await countLongTermMemoryRows(fixture.workspaceId);
  const bindingRows = await pool.query<{ label: string; workspaceRoleId: string }>(
    `SELECT ss.source_speaker_label AS label, b.workspace_role_id AS "workspaceRoleId"
     FROM source_speakers ss
     JOIN speaker_role_bindings b
       ON b.workspace_id = ss.workspace_id
      AND b.source_document_id = ss.source_document_id
      AND b.source_speaker_id = ss.id
     WHERE ss.source_document_id = $1
     ORDER BY ss.source_speaker_label ASC`,
    [sourceDocumentId]
  );
  const quality = await pool.query<{ report: { warnings: string[] } }>(
    "SELECT report FROM import_quality_reports WHERE source_document_id = $1",
    [sourceDocumentId]
  );

  expect(result.transcriptSource).toMatchObject({
    sourceKind: "agent_chat_transcript",
    sessionId: fixture.sessionId,
    allowedUpdateOwnerRoleId: fixture.userRoleId,
    importPolicy: "user_messages_only_with_agent_context"
  });
  expect(result.profileBuild.run).toMatchObject({
    sourceDocumentIds: [sourceDocumentId],
    targetRoleIds: [fixture.userRoleId],
    contextRoleIds: [fixture.personaTargetRoleId],
    otherRoleIds: [],
    status: "queued"
  });
  expect(result.speakerBindings).toHaveLength(2);
  expect(bindingRows.rows).toEqual([
    { label: "assistant", workspaceRoleId: fixture.personaTargetRoleId },
    { label: "user", workspaceRoleId: fixture.userRoleId }
  ]);
  expect(sourceRows).toEqual({
    sourceDocuments: 1,
    sourceSpeakers: 2,
    canonicalMessages: 2,
    importQualityReports: 1,
    profileBuildRuns: 1,
    queueOutbox: 1
  });
  expect(quality.rows[0]?.report.warnings).toEqual(["Skipped 1 trace-channel chat messages as trace-only rows."]);
  expect(memoryRows).toEqual({
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0,
    personaProfileBlocks: 0
  });
}

// Verifies duplicate imports for one session return the existing durable source/build rows.
async function expectDuplicateChatTranscriptImportToBeIdempotent(): Promise<void> {
  const fixture = await createAgentChatImportFixture();
  const sourceDocumentId = `source_chat_import_idempotent_${randomUUID()}`;
  const firstResult = await importRepository.importAgentChatTranscript({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    sourceDocumentId,
    allowedUpdateOwnerRoleId: fixture.userRoleId,
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "prompt.agent-chat-import.v1"
  });
  const secondResult = await importRepository.importAgentChatTranscript({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    allowedUpdateOwnerRoleId: fixture.userRoleId,
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "prompt.agent-chat-import.v1"
  });
  const sourceRows = await countImportedSourceRows(sourceDocumentId);
  const importedSessionRows = await countImportedSessionRows(fixture.workspaceId, fixture.sessionId);

  expect(secondResult.sourceDocument.id).toBe(firstResult.sourceDocument.id);
  expect(secondResult.profileBuild.run.id).toBe(firstResult.profileBuild.run.id);
  expect(secondResult.profileBuild.outbox.jobId).toBe(firstResult.profileBuild.outbox.jobId);
  expect(secondResult.speakerBindings.map((binding) => binding.id).sort()).toEqual(
    firstResult.speakerBindings.map((binding) => binding.id).sort()
  );
  expect(sourceRows).toMatchObject({ sourceDocuments: 1, profileBuildRuns: 1, queueOutbox: 1 });
  expect(importedSessionRows).toEqual({
    sourceDocuments: 1,
    profileBuildRuns: 1,
    queueOutbox: 1
  });
}

// Verifies using the Persona Agent target as the update owner rejects before partial source writes.
async function expectSimulatedTargetImportToRollback(): Promise<void> {
  const fixture = await createAgentChatImportFixture();
  const sourceDocumentId = `source_forbidden_${randomUUID()}`;

  await expect(
    importRepository.importAgentChatTranscript({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.sessionId,
      sourceDocumentId,
      allowedUpdateOwnerRoleId: fixture.personaTargetRoleId,
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.agent-chat-import.v1"
    })
  ).rejects.toMatchObject({
    code: "SIMULATED_TARGET_IMPORT_FORBIDDEN"
  } satisfies Partial<AgentChatTranscriptImportRepositoryError>);

  const sourceRows = await countImportedSourceRows(sourceDocumentId);
  expect(sourceRows).toMatchObject({ sourceDocuments: 0, canonicalMessages: 0, profileBuildRuns: 0, queueOutbox: 0 });
}

// Verifies a transcript import racing an existing in-flight run surfaces the typed single-flight code
// (not a raw pg 23505) via the 23505 index fallback, and rolls back every write with the summary NULL.
async function expectInFlightBuildImportToRejectWithTypedSingleFlight(): Promise<void> {
  const fixture = await createAgentChatImportFixture();
  const sourceDocumentId = `source_single_flight_${randomUUID()}`;
  // Seed one queued run so the workspace single-flight partial-unique index is already occupied.
  await pool.query(
    `INSERT INTO profile_build_runs (id, workspace_id, source_document_ids, target_role_ids, status, policy_version, prompt_version)
     VALUES ($1, $2, '[]'::jsonb, '[]'::jsonb, 'queued', 'policy.v1', 'prompt.v1')`,
    [`profile_build_run_${randomUUID()}`, fixture.workspaceId]
  );

  const error = await importRepository
    .importAgentChatTranscript({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.sessionId,
      sourceDocumentId,
      allowedUpdateOwnerRoleId: fixture.userRoleId,
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.agent-chat-import.v1"
    })
    .then(() => undefined)
    .catch((caught: unknown) => caught);

  expect(error).toBeInstanceOf(AgentChatTranscriptImportRepositoryError);
  expect((error as AgentChatTranscriptImportRepositoryError).code).toBe("PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT");
  // Negative space: the raw pg 23505 constraint violation never leaks through the typed envelope.
  expect((error as { code?: string }).code).not.toBe("23505");
  expect((error as { constraint?: string }).constraint).toBeUndefined();

  // The whole write transaction rolls back on the single-flight trip; only the seeded run remains.
  const sourceRows = await countImportedSourceRows(sourceDocumentId);
  expect(sourceRows).toMatchObject({ sourceDocuments: 0, canonicalMessages: 0, profileBuildRuns: 0, queueOutbox: 0 });
  const summaryRow = await pool.query<{ summary: string | null }>("SELECT summary FROM persona_chat_sessions WHERE id = $1", [fixture.sessionId]);
  expect(summaryRow.rows[0]?.summary).toBeNull();
}

// Creates a workspace, user role, persona target role, chat session, and persisted chat turn.
async function createAgentChatImportFixture(): Promise<AgentChatImportFixture> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_chat_import_${suffix}`;
  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [workspaceId, `Chat Import ${suffix}`]);
  const userRole = await roleRepository.createWorkspaceRole({
    workspaceId,
    displayName: `User ${suffix}`,
    aliases: [],
    profileClass: "target"
  });
  const personaTargetRole = await roleRepository.createWorkspaceRole({
    workspaceId,
    displayName: `Persona Target ${suffix}`,
    aliases: [],
    profileClass: "target"
  });
  const session = await chatRepository.startPersonaChatSession({
    workspaceId,
    targetRoleId: personaTargetRole.id,
    title: "Import candidate chat"
  });
  await chatRepository.recordPersonaChatTurn({
    workspaceId,
    sessionId: session.id,
    userMessageText: "I usually prefer direct planning notes.",
    personaMessageText: "From the saved profile, direct planning fits.",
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
  // 084: a trace-channel row stands in for the retired assistant_system trace-only message; the
  // import skip rule now keys on channel !== 'chat'.
  await pool.query(
    `INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, channel, content_kind, text)
     VALUES ($1, $2, $3, 'system', 'trace', 'text', $4)`,
    [`chat_msg_system_${suffix}`, workspaceId, session.id, "Internal routing note."]
  );

  return {
    workspaceId,
    userRoleId: userRole.id,
    personaTargetRoleId: personaTargetRole.id,
    sessionId: session.id
  };
}

// Counts rows written by one imported transcript source and queued build.
async function countImportedSourceRows(sourceDocumentId: string): Promise<{
  sourceDocuments: number;
  sourceSpeakers: number;
  canonicalMessages: number;
  importQualityReports: number;
  profileBuildRuns: number;
  queueOutbox: number;
}> {
  const result = await pool.query<{
    sourceDocuments: number;
    sourceSpeakers: number;
    canonicalMessages: number;
    importQualityReports: number;
    profileBuildRuns: number;
    queueOutbox: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM source_documents WHERE id = $1) AS "sourceDocuments",
       (SELECT count(*)::int FROM source_speakers WHERE source_document_id = $1) AS "sourceSpeakers",
       (SELECT count(*)::int FROM canonical_conversation_messages WHERE source_document_id = $1) AS "canonicalMessages",
       (SELECT count(*)::int FROM import_quality_reports WHERE source_document_id = $1) AS "importQualityReports",
       (SELECT count(*)::int FROM profile_build_runs WHERE source_document_ids = to_jsonb(ARRAY[$1]::text[])) AS "profileBuildRuns",
       (SELECT count(*)::int
          FROM queue_outbox qo
          JOIN profile_build_runs pbr
            ON pbr.workspace_id = qo.workspace_id
           AND (qo.payload->>'profileBuildRunId') = pbr.id
         WHERE pbr.source_document_ids = to_jsonb(ARRAY[$1]::text[])) AS "queueOutbox"`,
    [sourceDocumentId]
  );

  return requiredFirstRow(result.rows, "imported source row count");
}

// Counts imported sources and queued builds for one chat session.
async function countImportedSessionRows(
  workspaceId: string,
  sessionId: string
): Promise<{
  sourceDocuments: number;
  profileBuildRuns: number;
  queueOutbox: number;
}> {
  const result = await pool.query<{
    sourceDocuments: number;
    profileBuildRuns: number;
    queueOutbox: number;
  }>(
    `WITH imported_sources AS (
       SELECT id
       FROM source_documents
       WHERE workspace_id = $1
         AND source_kind = 'agent_chat_transcript'
         AND source_manifest->>'sessionId' = $2
     )
     SELECT
       (SELECT count(*)::int FROM imported_sources) AS "sourceDocuments",
       (SELECT count(*)::int
          FROM profile_build_runs pbr
          JOIN imported_sources imported
            ON pbr.source_document_ids = to_jsonb(ARRAY[imported.id]::text[])) AS "profileBuildRuns",
       (SELECT count(*)::int
          FROM queue_outbox qo
          JOIN profile_build_runs pbr
            ON pbr.workspace_id = qo.workspace_id
           AND (qo.payload->>'profileBuildRunId') = pbr.id
          JOIN imported_sources imported
            ON pbr.source_document_ids = to_jsonb(ARRAY[imported.id]::text[])) AS "queueOutbox"`,
    [workspaceId, sessionId]
  );

  return requiredFirstRow(result.rows, "imported session row count");
}

// Counts long-term memory rows that chat import must not write directly.
async function countLongTermMemoryRows(workspaceId: string): Promise<{
  personaDocuments: number;
  personaVersionCommits: number;
  personaHeads: number;
  personaProfileBlocks: number;
}> {
  const result = await pool.query<{
    personaDocuments: number;
    personaVersionCommits: number;
    personaHeads: number;
    personaProfileBlocks: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM persona_documents WHERE workspace_id = $1) AS "personaDocuments",
       (SELECT count(*)::int FROM persona_version_commits WHERE workspace_id = $1) AS "personaVersionCommits",
       (SELECT count(*)::int FROM persona_heads WHERE workspace_id = $1) AS "personaHeads",
       (SELECT count(*)::int FROM persona_profile_blocks WHERE workspace_id = $1) AS "personaProfileBlocks"`,
    [workspaceId]
  );

  return requiredFirstRow(result.rows, "long-term memory row count");
}

// Returns the first row or fails loudly for impossible empty result sets.
function requiredFirstRow<Row>(rows: Row[], context: string): Row {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`Expected ${context} to return a row.`);
  }

  return row;
}
