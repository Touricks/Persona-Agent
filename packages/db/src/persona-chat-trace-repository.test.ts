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

interface ChatMemoryRowCounts {
  personaDocuments: number;
  personaVersionCommits: number;
  personaHeads: number;
  personaProfileBlocks: number;
  sourceDocuments: number;
  canonicalMessages: number;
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
    strategy: "langchain",
    rounds: 2,
    stopReason: "completed",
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
  expect(result.personaMessage).toMatchObject({ sender: "assistant", channel: "chat", replyStatus: "answered" });
  expect(result.toolCalls.map((toolCall) => toolCall.toolKind)).toEqual(["profile_read", "reply_status"]);
  expect(result.trace).toMatchObject({
    sessionId: session.id,
    targetRoleIds: [fixture.targetRoleId],
    usedPersonaCommitIds: [fixture.commitId],
    usedProfileBlockIds: ["block_role_1"],
    replyStatus: "answered"
  });
  expect(result.trace).toMatchObject({
    strategy: "langchain",
    rounds: 2,
    stopReason: "completed"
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

// Verifies session detail and message list reads are durable workspace-scoped views.
async function expectSessionDetailAndMessageListReadModels(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId,
    title: "Detail page"
  });
  const sessions = await repository.listPersonaChatSessions(fixture.workspaceId);
  const detail = await repository.getPersonaChatSessionDetail({ workspaceId: fixture.workspaceId, sessionId: session.id });
  const messages = await repository.listPersonaChatMessages({ workspaceId: fixture.workspaceId, sessionId: session.id });

  expect(sessions.sessions.map((item) => item.id)).toContain(session.id);
  expect(detail.session).toMatchObject({ id: session.id, defaultCommitId: fixture.commitId, title: "Detail page" });
  expect(detail.targetRole).toMatchObject({
    id: fixture.targetRoleId,
    displayName: "Target",
    hasActivePersonaDocument: true,
    activeCommitId: fixture.commitId,
    activeCommitNumber: 1
  });
  expect(detail.activeCommitNumber).toBe(1);
  expect(messages.messages).toEqual([]);
}

// Verifies one user message and its chat-response outbox intent are inserted atomically.
async function expectAppendUserMessageCreatesOutboxWithoutMemoryMutation(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId
  });
  const beforeMemoryCounts = await countLongTermMemoryRows(fixture.workspaceId);
  const result = await repository.appendUserMessageAndEnqueueReply({
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    messageText: "How would they answer this?"
  });
  const outbox = await pool.query<{
    queueName: string;
    jobName: string;
    jobId: string;
    payload: { workspaceId: string; sessionId: string; userMessageId: string };
    status: string;
  }>(
    `SELECT
       queue_name AS "queueName",
       job_name AS "jobName",
       job_id AS "jobId",
       payload,
       status
     FROM queue_outbox
     WHERE id = $1`,
    [result.outbox.id]
  );
  const messages = await repository.listPersonaChatMessages({ workspaceId: fixture.workspaceId, sessionId: session.id });
  const afterMemoryCounts = await countLongTermMemoryRows(fixture.workspaceId);

  expect(result.message).toMatchObject({ sessionId: session.id, sender: "user", channel: "chat", content: { kind: "text", text: "How would they answer this?" } });
  expect(result.responseStatus).toMatchObject({ sessionId: session.id, userMessageId: result.message.id, status: "pending" });
  expect(result.outbox).toMatchObject({
    queueName: "chat-response",
    jobName: "generate_persona_chat_reply",
    idempotencyKey: `chat:${session.id}:${result.message.id}`
  });
  expect(outbox.rows[0]).toMatchObject({
    queueName: "chat-response",
    jobName: "generate_persona_chat_reply",
    jobId: result.outbox.jobId,
    status: "pending",
    payload: { workspaceId: fixture.workspaceId, sessionId: session.id, userMessageId: result.message.id }
  });
  expect(messages.messages.map((message) => message.id)).toEqual([result.message.id]);
  expect(afterMemoryCounts).toEqual(beforeMemoryCounts);
}

// Verifies the worker path records a reply for an existing user message exactly once.
async function expectRecordReplyForExistingUserMessageIsIdempotent(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId
  });
  const sent = await repository.appendUserMessageAndEnqueueReply({
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    messageText: "How would this target respond?"
  });
  const beforeMemoryCounts = await countLongTermMemoryRows(fixture.workspaceId);
  const input = {
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    userMessageId: sent.message.id,
    personaMessageText: "They would answer from existing profile blocks.",
    targetRoleIds: [fixture.targetRoleId],
    usedPersonaCommitIds: [fixture.commitId],
    usedProfileBlockIds: ["block_role_1"],
    replyStatus: "answered" as const,
    promptVersion: "prompt.persona.reply.generate.v1",
    policyVersion: "persona-memory-v10-p0",
    modelRef: "model.chat.v1",
    toolCalls: [
      {
        toolName: "get_role_profile_block",
        toolKind: "profile_read" as const,
        inputSummary: { section: "role_profile" },
        outputSummary: { profileBlockIds: ["block_role_1"], outputLength: 42 },
        status: "succeeded" as const
      },
      {
        toolName: "assess_persona_reply_status",
        toolKind: "reply_status" as const,
        inputSummary: { profileBlockIds: ["block_role_1"] },
        outputSummary: { status: "answered", reasonCode: "ok_profile_context" },
        status: "succeeded" as const
      },
      {
        toolName: "generate_persona_reply",
        toolKind: "trace" as const,
        inputSummary: { lockedReplyStatus: "answered", profileBlockCount: 1 },
        outputSummary: { outputTextLength: 42 },
        status: "succeeded" as const
      }
    ]
  };
  const first = await repository.recordPersonaChatReplyForUserMessage(input);
  const second = await repository.recordPersonaChatReplyForUserMessage(input);
  const messages = await repository.listPersonaChatMessages({ workspaceId: fixture.workspaceId, sessionId: session.id });
  const responseStatus = await repository.getPersonaChatResponseStatus({
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    userMessageId: sent.message.id
  });
  const rowCounts = await countChatRows(session.id);
  const afterMemoryCounts = await countLongTermMemoryRows(fixture.workspaceId);

  expect(first.status).toBe("created");
  expect(second.status).toBe("already_completed");
  expect(second.personaMessage.id).toBe(first.personaMessage.id);
  expect(second.trace.id).toBe(first.trace.id);
  expect(messages.messages.map((message) => message.sender)).toEqual(["user", "assistant"]);
  expect(responseStatus).toMatchObject({
    status: "completed",
    userMessageId: sent.message.id,
    personaMessageId: first.personaMessage.id,
    traceId: first.trace.id
  });
  expect(rowCounts).toEqual({ messages: 2, toolCalls: 3, traces: 1 });
  expect(afterMemoryCounts).toEqual(beforeMemoryCounts);
}

// Verifies the retrieval-loop intermediate turns persist as ordered trace-channel rows beside the
// final reply, and that an idempotent replay never re-inserts them (084 S2 D3).
async function expectRecordReplyPersistsLoopMessagesAsTraceRows(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId
  });
  const sent = await repository.appendUserMessageAndEnqueueReply({
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    messageText: "How would this target respond about planning?"
  });
  const input = {
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    userMessageId: sent.message.id,
    personaMessageText: "They would answer with a concise plan.",
    targetRoleIds: [fixture.targetRoleId],
    usedPersonaCommitIds: [fixture.commitId],
    usedProfileBlockIds: ["block_topic"],
    replyStatus: "answered" as const,
    promptVersion: "prompt.persona.reply.generate.v1",
    policyVersion: "persona-memory-v10-p0",
    modelRef: "model.chat.v1",
    loopMessages: [
      {
        sender: "assistant" as const,
        content: {
          kind: "tool_use" as const,
          toolCalls: [{ toolCallId: "call_topic_1", toolName: "search_topic_memory", args: { query: "planning" } }]
        }
      },
      {
        sender: "tool" as const,
        content: {
          kind: "tool_result" as const,
          toolCallId: "call_topic_1",
          toolName: "search_topic_memory",
          toolKind: "profile_read" as const,
          status: "succeeded" as const,
          summary: { profileBlockIds: ["block_topic"], section: "topic_memory", outputLength: 42 }
        }
      }
    ],
    toolCalls: [
      {
        toolName: "assess_persona_reply_status",
        toolKind: "reply_status" as const,
        inputSummary: { profileBlockIds: ["block_topic"] },
        outputSummary: { status: "answered", reasonCode: "ok_profile_context" },
        status: "succeeded" as const
      }
    ]
  };
  const first = await repository.recordPersonaChatReplyForUserMessage(input);
  const messages = await repository.listPersonaChatMessages({ workspaceId: fixture.workspaceId, sessionId: session.id });
  const turnIndexRows = await pool.query<{ sender: string; channel: string; contentKind: string; turnIndex: number }>(
    `SELECT sender, channel, content_kind AS "contentKind", turn_index AS "turnIndex"
     FROM persona_chat_messages WHERE session_id = $1 ORDER BY created_at ASC, turn_index ASC, id ASC`,
    [session.id]
  );

  // List order: user (chat/text) → assistant tool_use (trace) → tool tool_result (trace) → final
  // reply (chat), with turn_index strictly increasing and the reply last.
  expect(messages.messages.map((message) => ({ sender: message.sender, channel: message.channel, kind: message.content.kind }))).toEqual([
    { sender: "user", channel: "chat", kind: "text" },
    { sender: "assistant", channel: "trace", kind: "tool_use" },
    { sender: "tool", channel: "trace", kind: "tool_result" },
    { sender: "assistant", channel: "chat", kind: "text" }
  ]);
  expect(turnIndexRows.rows.map((row) => row.turnIndex)).toEqual([0, 1, 2, 3]);
  const lastMessage = messages.messages.at(-1);
  expect(lastMessage).toMatchObject({ sender: "assistant", channel: "chat", replyStatus: "answered" });
  expect(lastMessage?.id).toBe(first.personaMessage.id);

  // Idempotent replay short-circuits before any insert, so loop rows are never duplicated.
  const second = await repository.recordPersonaChatReplyForUserMessage(input);
  const afterReplay = await countChatRows(session.id);
  expect(second.status).toBe("already_completed");
  expect(afterReplay.messages).toBe(4);
}

// Verifies worker reply persistence rejects missing user messages.
async function expectRecordReplyRejectsMissingUserMessage(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId
  });

  await expect(
    repository.recordPersonaChatReplyForUserMessage({
      workspaceId: fixture.workspaceId,
      sessionId: session.id,
      userMessageId: "chat_message_missing",
      personaMessageText: "No write should happen.",
      targetRoleIds: [fixture.targetRoleId],
      usedPersonaCommitIds: [fixture.commitId],
      usedProfileBlockIds: [],
      replyStatus: "insufficient_profile",
      promptVersion: "prompt.persona.reply.generate.v1",
      policyVersion: "persona-memory-v10-p0",
      toolCalls: [
        {
          toolName: "assess_persona_reply_status",
          toolKind: "reply_status",
          inputSummary: {},
          outputSummary: { status: "insufficient_profile", reasonCode: "missing_role_profile" },
          status: "succeeded"
        }
      ]
    })
  ).rejects.toMatchObject({ code: "CHAT_MESSAGE_NOT_FOUND" } satisfies Partial<PersonaChatTraceRepositoryError>);
  await expect(countChatRows(session.id)).resolves.toEqual({ messages: 0, toolCalls: 0, traces: 0 });
}

// Verifies response status moves from pending to completed when trace and persona reply rows exist.
async function expectResponseStatusUsesDurableTraceEvidence(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId
  });
  const sent = await repository.appendUserMessageAndEnqueueReply({
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    messageText: "Can you answer?"
  });
  const pending = await repository.getPersonaChatResponseStatus({
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    userMessageId: sent.message.id
  });
  const traceId = `chat_trace_${randomUUID()}`;
  const personaMessageId = `chat_message_${randomUUID()}`;
  await pool.query(
    `INSERT INTO persona_chat_traces
       (id, workspace_id, session_id, user_message_id, target_role_ids, used_persona_commit_ids, used_profile_block_ids, tool_call_trace_ids, reply_status, prompt_version, policy_version)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, 'answered', 'prompt.v1', 'policy.v1')`,
    [
      traceId,
      fixture.workspaceId,
      session.id,
      sent.message.id,
      JSON.stringify([fixture.targetRoleId]),
      JSON.stringify([fixture.commitId]),
      JSON.stringify([]),
      JSON.stringify([])
    ]
  );
  await pool.query(
    `INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, channel, content_kind, text, reply_status, trace_id)
     VALUES ($1, $2, $3, 'assistant', 'chat', 'text', 'Persona reply.', 'answered', $4)`,
    [personaMessageId, fixture.workspaceId, session.id, traceId]
  );
  const completed = await repository.getPersonaChatResponseStatus({
    workspaceId: fixture.workspaceId,
    sessionId: session.id,
    userMessageId: sent.message.id
  });

  expect(pending.status).toBe("pending");
  expect(completed).toMatchObject({ status: "completed", traceId, personaMessageId });
}

// Verifies inactive sessions reject user messages before message/outbox writes.
async function expectInactiveSessionRejectsUserMessage(): Promise<void> {
  const fixture = await createChatTraceFixture();
  const session = await repository.startPersonaChatSession({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    defaultCommitId: fixture.commitId
  });
  await pool.query("UPDATE persona_chat_sessions SET status = 'archived' WHERE id = $1", [session.id]);

  await expect(
    repository.appendUserMessageAndEnqueueReply({
      workspaceId: fixture.workspaceId,
      sessionId: session.id,
      messageText: "This should be rejected."
    })
  ).rejects.toMatchObject({ code: "PERSONA_CHAT_SESSION_NOT_ACTIVE" } satisfies Partial<PersonaChatTraceRepositoryError>);
  await expect(countChatRows(session.id)).resolves.toEqual({ messages: 0, toolCalls: 0, traces: 0 });
  const outboxCount = await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM queue_outbox WHERE workspace_id = $1", [
    fixture.workspaceId
  ]);

  expect(outboxCount.rows[0]?.count).toBe(0);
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
  await pool.query("INSERT INTO persona_heads (workspace_id, target_role_id, active_commit_id) VALUES ($1, $2, $3)", [
    workspaceId,
    targetRoleId,
    commitId
  ]);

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

// Counts long-term memory tables that ordinary Persona Chat messages must not mutate.
async function countLongTermMemoryRows(workspaceId: string): Promise<ChatMemoryRowCounts> {
  const result = await pool.query<ChatMemoryRowCounts>(
    `SELECT
       (SELECT count(*)::int FROM persona_documents WHERE workspace_id = $1) AS "personaDocuments",
       (SELECT count(*)::int FROM persona_version_commits WHERE workspace_id = $1) AS "personaVersionCommits",
       (SELECT count(*)::int FROM persona_heads WHERE workspace_id = $1) AS "personaHeads",
       (SELECT count(*)::int FROM persona_profile_blocks WHERE workspace_id = $1) AS "personaProfileBlocks",
       (SELECT count(*)::int FROM source_documents WHERE workspace_id = $1) AS "sourceDocuments",
       (SELECT count(*)::int FROM canonical_conversation_messages WHERE workspace_id = $1) AS "canonicalMessages"`,
    [workspaceId]
  );

  return result.rows[0] ?? {
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0,
    personaProfileBlocks: 0,
    sourceDocuments: 0,
    canonicalMessages: 0
  };
}

test("records Persona Chat turn trace with locked reply status", expectRecordTurnPersistsTraceAndStatus);
test("rolls back Persona Chat turn when reply status tool output is invalid", expectReplyStatusMismatchRollsBackTurn);
test("reads Persona Chat session detail and empty message list", expectSessionDetailAndMessageListReadModels);
test("appends user message and queue outbox without long-term memory mutation", expectAppendUserMessageCreatesOutboxWithoutMemoryMutation);
test("records worker Persona Chat reply for an existing user message idempotently", expectRecordReplyForExistingUserMessageIsIdempotent);
test("persists retrieval-loop intermediate turns as ordered trace-channel rows without replay duplication", expectRecordReplyPersistsLoopMessagesAsTraceRows);
test("rejects worker Persona Chat reply when the user message is missing", expectRecordReplyRejectsMissingUserMessage);
test("derives Persona Chat response status from durable trace evidence", expectResponseStatusUsesDurableTraceEvidence);
test("rejects user messages for inactive Persona Chat sessions", expectInactiveSessionRejectsUserMessage);
