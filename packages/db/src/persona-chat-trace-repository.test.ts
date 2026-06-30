// Persona Chat trace repository tests for atomic chat turn persistence.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { PersonaChatTraceRepository, PersonaChatTraceRepositoryError } from "./persona-chat-trace-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_chat_trace_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const repository = new PersonaChatTraceRepository(pool);

interface ChatTraceFixture {
  workspaceId: string;
  targetRoleId: string;
  commitId: string;
}

// Opens an isolated schema for Persona Chat trace repository integration tests.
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

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Verifies a full chat turn persists messages, tool calls, trace, and locked status.
async function expectRecordTurnPersistsTraceAndStatus(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId,
    title: "Planning"
  });
  const result = await repository.recordPersonaChatTurn({
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    userMessageText: "How would they answer?",
    personaMessageText: "They would answer from the saved profile.",
    targetRoleIds: [fixture.targetRoleId],
    usedPersonaCommitIds: [fixture.commitId],
    usedProfileBlockIds: ["block_role_1"],
    replyStatus: "answered",
    promptVersion: "prompt.persona.reply.generate.v1",
    policyVersion: "persona-memory-v10-p0",
    modelRef: "model.v1",
    toolCalls: [
      {
        toolName: "get_role_profile_block",
        toolKind: "profile_read",
        inputSummary: { section: "role_profile" },
        outputSummary: { profileBlockIds: ["block_role_1"] },
        status: "succeeded"
      },
      {
        toolName: "assess_persona_reply_status",
        toolKind: "reply_status",
        inputSummary: { profileBlockIds: ["block_role_1"] },
        outputSummary: { status: "answered", reasonCode: "ok_profile_context" },
        status: "succeeded"
      }
    ]
  });
  const persistedPersonaMessage = await pool.query<{ traceId: string | null; replyStatus: string | null }>(
    `SELECT trace_id AS "traceId", reply_status AS "replyStatus"
     FROM persona_chat_messages
     WHERE id = $1`,
    [result.personaMessage.id]
  );
  const persistedCounts = await countChatRows(session.id);

  expect(session).toMatchObject({ workspaceId: fixture.workspaceId, targetRoleId: fixture.targetRoleId, defaultCommitId: fixture.commitId });
  expect(result.userMessage.sender).toBe("user");
  expect(result.personaMessage).toMatchObject({ sender: "persona_agent", replyStatus: "answered" });
  expect(result.toolCalls.map((toolCall) => toolCall.toolKind)).toEqual(["profile_read", "reply_status"]);
  expect(result.trace).toMatchObject({
    sessionId: session.id,
    targetRoleIds: [fixture.targetRoleId],
    usedPersonaCommitIds: [fixture.commitId],
    usedProfileBlockIds: ["block_role_1"],
    replyStatus: "answered"
  });
  expect(result.trace.toolCallTraceIds).toHaveLength(2);
  expect(persistedPersonaMessage.rows[0]).toMatchObject({ traceId: result.trace.id, replyStatus: "answered" });
  expect(persistedCounts).toEqual({ messages: 2, toolCalls: 2, traces: 1 });
}

// Verifies mismatched reply status rejects and rolls back the whole chat turn.
async function expectReplyStatusMismatchRollsBackTurn(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId
  });

  await expect(
    repository.recordPersonaChatTurn({
      workspaceId: fixture.workspaceId,
      sessionId: session.id,
      userMessageText: "What should happen?",
      personaMessageText: "This should not persist.",
      targetRoleIds: [fixture.targetRoleId],
      usedPersonaCommitIds: [fixture.commitId],
      usedProfileBlockIds: ["block_role_1"],
      replyStatus: "answered",
      promptVersion: "prompt.persona.reply.generate.v1",
      policyVersion: "persona-memory-v10-p0",
      toolCalls: [
        {
          toolName: "assess_persona_reply_status",
          toolKind: "reply_status",
          inputSummary: { profileBlockIds: ["block_role_1"] },
          outputSummary: { status: "needs_clarification", reasonCode: "ambiguous_topic" },
          status: "succeeded"
        }
      ]
    })
  ).rejects.toMatchObject({ code: "REPLY_STATUS_MISMATCH" } satisfies Partial<PersonaChatTraceRepositoryError>);

  await expect(
    repository.recordPersonaChatTurn({
      workspaceId: fixture.workspaceId,
      sessionId: session.id,
      userMessageText: "What should happen?",
      personaMessageText: "This should not persist.",
      targetRoleIds: [fixture.targetRoleId],
      usedPersonaCommitIds: [fixture.commitId],
      usedProfileBlockIds: ["block_role_1"],
      replyStatus: "answered",
      promptVersion: "prompt.persona.reply.generate.v1",
      policyVersion: "persona-memory-v10-p0",
      toolCalls: []
    })
  ).rejects.toMatchObject({ code: "REPLY_STATUS_TOOLCALL_MISSING" } satisfies Partial<PersonaChatTraceRepositoryError>);

  await expect(countChatRows(session.id)).resolves.toEqual({ messages: 0, toolCalls: 0, traces: 0 });
}

// Creates workspace, target role, and persona commit rows for chat trace tests.
async function createChatTraceFixture(): Promise<ChatTraceFixture> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_chat_trace_${suffix}`;
  const targetRoleId = `role_target_${suffix}`;
  const commitId = `commit_chat_${suffix}`;

  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [workspaceId, "Chat Trace Workspace"]);
  await pool.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class) VALUES ($1, $2, $3, '[]'::jsonb, 'target')",
    [targetRoleId, workspaceId, "Target"]
  );
  await pool.query(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, trigger, source_manifest_hash, profile_document_hash)
     VALUES ($1, $2, $3, 1, 'conversation_profile_merge', $4, $5)`,
    [commitId, workspaceId, targetRoleId, `source_${suffix}`, `document_${suffix}`]
  );

  return { workspaceId, targetRoleId, commitId };
}

// Counts chat turn rows persisted for one session.
async function countChatRows(sessionId: string): Promise<{ messages: number; toolCalls: number; traces: number }> {
  const [messages, toolCalls, traces] = await Promise.all([
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_chat_messages WHERE session_id = $1", [sessionId]),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_chat_tool_calls WHERE session_id = $1", [sessionId]),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_chat_traces WHERE session_id = $1", [sessionId])
  ]);

  return {
    messages: messages.rows[0]?.count ?? 0,
    toolCalls: toolCalls.rows[0]?.count ?? 0,
    traces: traces.rows[0]?.count ?? 0
  };
}

test("records Persona Chat turn trace with locked reply status", expectRecordTurnPersistsTraceAndStatus);
test("rolls back Persona Chat turn when reply status tool output is invalid", expectReplyStatusMismatchRollsBackTurn);
