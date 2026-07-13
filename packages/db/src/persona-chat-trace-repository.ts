// Repository for Persona Chat sessions, messages, tool calls, and trace persistence.
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  mapPersonaChatMessageDbRow,
  personaChatMessageSelectColumns,
  type PersonaChatMessageDbRow
} from "./persona-chat-message-row";
import {
  generatePersonaChatReplyTaskSchema,
  personaChatMessageListResponseSchema,
  personaChatMessageContextResponseSchema,
  personaChatOutboxSummarySchema,
  personaChatResponseStatusSchema,
  personaChatSessionDetailResponseSchema,
  personaChatSessionListResponseSchema,
  personaChatSessionSchema,
  personaChatToolCallSchema,
  personaChatTraceSchema,
  type PersonaChatMessageContent,
  type PersonaChatMessageContextResponse,
  type PersonaChatMessageListResponse,
  type PersonaChatOutboxSummary,
  type PersonaChatResponseStatus,
  type PersonaChatSessionDetailResponse,
  type PersonaChatSessionListResponse,
  type PersonaChatMessage,
  type PersonaChatSession,
  type PersonaChatChannel,
  type PersonaChatSender,
  type PersonaChatToolCall,
  type PersonaChatToolCallStatus,
  type PersonaChatToolKind,
  type PersonaChatTrace,
  type ProfileSection,
  type PersonaReplyStatus,
  type SendPersonaChatMessageResponse
} from "@persona-memory/contracts";

export type PersonaChatTraceRepositoryErrorCode =
  | "CHAT_SESSION_NOT_FOUND"
  | "CHAT_MESSAGE_NOT_FOUND"
  | "PERSONA_CHAT_SESSION_NOT_ACTIVE"
  | "PERSONA_CHAT_TARGET_NOT_READY"
  | "TARGET_ROLE_NOT_FOUND"
  | "PERSONA_COMMIT_NOT_FOUND"
  | "REPLY_STATUS_TOOLCALL_MISSING"
  | "REPLY_STATUS_MISMATCH"
  | "COUNTERPART_ROLE_NOT_FOUND";

export interface StartPersonaChatSessionInput {
  workspaceId: string;
  targetRoleId: string;
  defaultCommitId?: string;
  title?: string;
  sessionId?: string;
  // E6 (ADR-003 A1): session identity. self may omit counterpart (resolved to the workspace's
  // user_self role when one exists); roleplay carries the played role id.
  interlocutorMode?: "self" | "roleplay";
  counterpartRoleId?: string;
}

export interface WorkspaceScopedChatSessionInput {
  workspaceId: string;
  sessionId: string;
}

export interface SendPersonaChatUserMessageInput extends WorkspaceScopedChatSessionInput {
  messageText: string;
}

export interface GetPersonaChatResponseStatusInput extends WorkspaceScopedChatSessionInput {
  userMessageId: string;
}

export interface RecordPersonaChatToolCallInput {
  id?: string;
  toolName: string;
  toolKind: PersonaChatToolKind;
  inputSummary: Record<string, unknown>;
  outputSummary: Record<string, unknown>;
  status: PersonaChatToolCallStatus;
}

// D3: one retrieval-loop intermediate turn to persist as a trace-channel message row. Structurally
// mirrors the deepagent-runtime PersonaChatLoopMessageInput (both build on the same contract
// PersonaChatMessageContent) so the runtime stays db-free.
export interface PersonaChatLoopMessageInput {
  sender: "assistant" | "tool";
  content: PersonaChatMessageContent;
}

export interface RecordPersonaChatTurnInput {
  workspaceId: string;
  sessionId: string;
  userMessageId?: string;
  userMessageText: string;
  personaMessageId?: string;
  personaMessageText: string;
  targetRoleIds: string[];
  usedPersonaCommitIds: string[];
  usedProfileBlockIds: string[];
  toolCalls: RecordPersonaChatToolCallInput[];
  // D3: retrieval-loop intermediate turns inserted as trace-channel rows before the final reply.
  loopMessages?: PersonaChatLoopMessageInput[];
  replyStatus: PersonaReplyStatus;
  strategy?: "fixed" | "langchain";
  fallbackReason?: string;
  rounds?: number;
  stopReason?: "completed" | "max_rounds" | "fallback" | "already_completed";
  modelRef?: string;
  promptVersion: string;
  policyVersion: string;
  traceId?: string;
}

export interface RecordPersonaChatReplyForUserMessageInput {
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
  personaMessageId?: string;
  personaMessageText: string;
  targetRoleIds: string[];
  usedPersonaCommitIds: string[];
  usedProfileBlockIds: string[];
  toolCalls: RecordPersonaChatToolCallInput[];
  // D3: retrieval-loop intermediate turns inserted as trace-channel rows before the final reply.
  loopMessages?: PersonaChatLoopMessageInput[];
  replyStatus: PersonaReplyStatus;
  strategy?: "fixed" | "langchain";
  fallbackReason?: string;
  rounds?: number;
  stopReason?: "completed" | "max_rounds" | "fallback" | "already_completed";
  modelRef?: string;
  promptVersion: string;
  policyVersion: string;
  traceId?: string;
}

export interface RecordPersonaChatTurnResult {
  userMessage: PersonaChatMessage;
  personaMessage: PersonaChatMessage;
  toolCalls: PersonaChatToolCall[];
  trace: PersonaChatTrace;
}

export type RecordPersonaChatReplyForUserMessageResult = RecordPersonaChatTurnResult & {
  status: "created" | "already_completed";
};

interface PersonaChatTraceInsertInput {
  workspaceId: string;
  sessionId: string;
  targetRoleIds: string[];
  usedPersonaCommitIds: string[];
  usedProfileBlockIds: string[];
  toolCalls: RecordPersonaChatToolCallInput[];
  replyStatus: PersonaReplyStatus;
  strategy?: "fixed" | "langchain";
  fallbackReason?: string;
  rounds?: number;
  stopReason?: "completed" | "max_rounds" | "fallback" | "already_completed";
  modelRef?: string;
  promptVersion: string;
  policyVersion: string;
  traceId?: string;
}

interface PersonaAgentRow {
  id: string;
}

interface PersonaChatSessionRow {
  id: string;
  workspaceId: string;
  personaAgentId: string;
  targetRoleId: string;
  defaultCommitId: string | null;
  status: "active" | "archived" | "imported" | "deleted";
  title: string | null;
  summary: string | null;
  interlocutorMode: "self" | "roleplay";
  counterpartRoleId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface PersonaChatSessionScopeRow extends PersonaChatSessionRow {
  targetRoleId: string;
}

interface PersonaChatSessionDetailRow extends PersonaChatSessionRow {
  counterpartDisplayName: string | null;
  targetDisplayName: string;
  targetNote: string;
  targetCreatedAt: Date;
  targetUpdatedAt: Date;
  activeCommitId: string | null;
  activeCommitNumber: number | null;
  activeCommitCreatedAt: Date | null;
}

interface PersonaChatResponseStatusRow {
  traceId: string | null;
  personaMessageId: string | null;
  outboxStatus: "pending" | "publishing" | "sent" | "failed_retryable" | "failed_final" | null;
  lastErrorRedacted: string | null;
}

interface PersonaChatOutboxRow {
  id: string;
  queueName: "chat-response";
  jobName: "generate_persona_chat_reply";
  jobId: string;
}

interface PersonaChatToolCallRow {
  id: string;
  workspaceId: string;
  sessionId: string;
  userMessageId: string | null;
  toolName: string;
  toolKind: PersonaChatToolKind;
  inputSummary: unknown;
  outputSummary: unknown;
  status: PersonaChatToolCallStatus;
  createdAt: Date;
}

interface PersonaChatTraceRow {
  id: string;
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
  targetRoleIds: unknown;
  usedPersonaCommitIds: unknown;
  usedProfileBlockIds: unknown;
  toolCallTraceIds: unknown;
  replyStatus: PersonaReplyStatus;
  strategy: "fixed" | "langchain" | null;
  fallbackReason: string | null;
  rounds: number | null;
  stopReason: "completed" | "max_rounds" | "fallback" | "already_completed" | null;
  createdAt: Date;
}

export class PersonaChatTraceRepositoryError extends Error {
  readonly code: PersonaChatTraceRepositoryErrorCode;

  // Creates a typed Persona Chat trace repository error for API mapping.
  constructor(code: PersonaChatTraceRepositoryErrorCode, message: string) {
    super(message);
    this.name = "PersonaChatTraceRepositoryError";
    this.code = code;
  }
}

export class PersonaChatTraceRepository {
  private readonly pool: Pool;

  // Creates a Persona Chat trace repository over a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Creates a Persona Chat session for a target role, creating the persona agent row when needed.
  async startPersonaChatSession(input: StartPersonaChatSessionInput): Promise<PersonaChatSession> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      if (input.defaultCommitId !== undefined) {
        await assertPersonaCommitExists(client, input.workspaceId, input.targetRoleId, input.defaultCommitId);
      }
      const personaAgentId = await upsertPersonaAgentForRole(client, input.workspaceId, input.targetRoleId);
      const session = await insertPersonaChatSession(client, input, personaAgentId);
      await client.query("COMMIT");

      return session;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Lists Persona Chat sessions for one workspace in most-recent-first order.
  async listPersonaChatSessions(workspaceId: string): Promise<PersonaChatSessionListResponse> {
    const result = await this.pool.query<PersonaChatSessionRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         persona_agent_id AS "personaAgentId",
         target_role_id AS "targetRoleId",
         default_commit_id AS "defaultCommitId",
         status,
         title,
       summary,
       interlocutor_mode AS "interlocutorMode",
       counterpart_role_id AS "counterpartRoleId",
         summary,
         interlocutor_mode AS "interlocutorMode",
         counterpart_role_id AS "counterpartRoleId",
         created_at AS "createdAt",
         updated_at AS "updatedAt"
       FROM persona_chat_sessions
       WHERE workspace_id = $1
       ORDER BY updated_at DESC, created_at DESC, id ASC`,
      [workspaceId]
    );

    return personaChatSessionListResponseSchema.parse({
      sessions: result.rows.map(mapPersonaChatSessionRow)
    });
  }

  // Reads one chat session with target-role and active commit metadata.
  async getPersonaChatSessionDetail(input: WorkspaceScopedChatSessionInput): Promise<PersonaChatSessionDetailResponse> {
    const result = await this.pool.query<PersonaChatSessionDetailRow>(
      `SELECT
         pcs.id,
         pcs.workspace_id AS "workspaceId",
         pcs.persona_agent_id AS "personaAgentId",
         pcs.target_role_id AS "targetRoleId",
         pcs.default_commit_id AS "defaultCommitId",
         pcs.status,
         pcs.title,
         pcs.summary,
         pcs.interlocutor_mode AS "interlocutorMode",
         pcs.counterpart_role_id AS "counterpartRoleId",
         pcs.created_at AS "createdAt",
         pcs.updated_at AS "updatedAt",
         wr.display_name AS "targetDisplayName",
         wr.note AS "targetNote",
         wr.created_at AS "targetCreatedAt",
         wr.updated_at AS "targetUpdatedAt",
         cwr.display_name AS "counterpartDisplayName",
         ph.active_commit_id AS "activeCommitId",
         pvc.commit_number AS "activeCommitNumber",
         pvc.created_at AS "activeCommitCreatedAt"
       FROM persona_chat_sessions pcs
       JOIN workspace_roles wr
         ON wr.workspace_id = pcs.workspace_id
        AND wr.id = pcs.target_role_id
       LEFT JOIN workspace_roles cwr
         ON cwr.workspace_id = pcs.workspace_id
        AND cwr.id = pcs.counterpart_role_id
       LEFT JOIN persona_heads ph
         ON ph.workspace_id = pcs.workspace_id
        AND ph.target_role_id = pcs.target_role_id
       LEFT JOIN persona_version_commits pvc
         ON pvc.workspace_id = pcs.workspace_id
        AND pvc.target_role_id = pcs.target_role_id
        AND pvc.id = COALESCE(pcs.default_commit_id, ph.active_commit_id)
       WHERE pcs.workspace_id = $1 AND pcs.id = $2`,
      [input.workspaceId, input.sessionId]
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new PersonaChatTraceRepositoryError("CHAT_SESSION_NOT_FOUND", `Persona Chat session '${input.sessionId}' was not found.`);
    }

    return mapPersonaChatSessionDetailRow(row);
  }

  // Lists immutable chat messages for one workspace-scoped session.
  async listPersonaChatMessages(input: WorkspaceScopedChatSessionInput): Promise<PersonaChatMessageListResponse> {
    const client = await this.pool.connect();
    try {
      await getChatSessionScope(client, input.workspaceId, input.sessionId);
      const result = await client.query<PersonaChatMessageDbRow>(
        `SELECT${personaChatMessageSelectColumns}
         FROM persona_chat_messages
         WHERE workspace_id = $1 AND session_id = $2
         ORDER BY created_at ASC, turn_index ASC, id ASC`,
        [input.workspaceId, input.sessionId]
      );

      return personaChatMessageListResponseSchema.parse({ messages: result.rows.map(mapPersonaChatMessageDbRow) });
    } finally {
      client.release();
    }
  }

  // Persists one user-authored message and a durable chat-response outbox intent atomically.
  async appendUserMessageAndEnqueueReply(input: SendPersonaChatUserMessageInput): Promise<SendPersonaChatMessageResponse> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await assertSessionCanAcceptUserMessages(client, input.workspaceId, input.sessionId);
      const message = await insertChatMessage(client, {
        workspaceId: input.workspaceId,
        sessionId: input.sessionId,
        sender: "user",
        text: input.messageText
      });
      const outbox = await insertChatResponseOutbox(client, input.workspaceId, input.sessionId, message.id);
      await touchChatSession(client, input.workspaceId, input.sessionId);
      await client.query("COMMIT");

      const responseStatus = personaChatResponseStatusSchema.parse({
        sessionId: input.sessionId,
        userMessageId: message.id,
        status: "pending"
      });

      return { message, responseStatus, outbox };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Reads durable reply-generation status for one user message.
  async getPersonaChatResponseStatus(input: GetPersonaChatResponseStatusInput): Promise<PersonaChatResponseStatus> {
    const client = await this.pool.connect();
    try {
      await getChatSessionScope(client, input.workspaceId, input.sessionId);
      await assertUserMessageExists(client, input);
      const jobId = deterministicChatResponseJobId(input.sessionId, input.userMessageId);
      const result = await client.query<PersonaChatResponseStatusRow>(
        `SELECT
           pct.id AS "traceId",
           pcm_reply.id AS "personaMessageId",
           qo.status AS "outboxStatus",
           qo.last_error_redacted AS "lastErrorRedacted"
         FROM persona_chat_messages pcm_user
         LEFT JOIN persona_chat_traces pct
           ON pct.workspace_id = pcm_user.workspace_id
          AND pct.session_id = pcm_user.session_id
          AND pct.user_message_id = pcm_user.id
         LEFT JOIN persona_chat_messages pcm_reply
           ON pcm_reply.workspace_id = pcm_user.workspace_id
          AND pcm_reply.session_id = pcm_user.session_id
          AND pcm_reply.trace_id = pct.id
          AND pcm_reply.sender = 'assistant'
          AND pcm_reply.channel = 'chat'
         LEFT JOIN queue_outbox qo
           ON qo.workspace_id = pcm_user.workspace_id
          AND qo.job_id = $3
         WHERE pcm_user.workspace_id = $1
           AND pcm_user.session_id = $2
           AND pcm_user.id = $4
           AND pcm_user.sender = 'user'
         LIMIT 1`,
        [input.workspaceId, input.sessionId, jobId, input.userMessageId]
      );
      const row = requiredFirstRow(result.rows, "persona chat response status");

      return mapPersonaChatResponseStatusRow(input.sessionId, input.userMessageId, row);
    } finally {
      client.release();
    }
  }

  // Returns the compact Chat-page context for one user message. This is a business read rather than a
  // Trace Console projection: it exposes no model request/response, provider trace, tool arguments, or
  // legacy trace envelope. The durable chat trace relation is used only to associate the already-saved
  // reply with its user message until that business relationship is modeled separately.
  async getPersonaChatMessageContext(input: GetPersonaChatResponseStatusInput): Promise<PersonaChatMessageContextResponse> {
    const responseStatus = await this.getPersonaChatResponseStatus(input);
    const toolCalls = await this.pool.query<{ tool_name: string; input_summary: unknown }>(
      `SELECT tool_name, input_summary
         FROM persona_chat_tool_calls
        WHERE workspace_id = $1
          AND session_id = $2
          AND user_message_id = $3
          AND tool_kind = 'profile_read'
        ORDER BY created_at ASC, id ASC`,
      [input.workspaceId, input.sessionId, input.userMessageId]
    );
    const memorySections = new Set<ProfileSection>();
    for (const toolCall of toolCalls.rows) {
      for (const section of memorySectionsForToolCall(toolCall.tool_name, parseRecord(toolCall.input_summary))) {
        memorySections.add(section);
      }
    }
    return personaChatMessageContextResponseSchema.parse({
      sessionId: input.sessionId,
      userMessageId: input.userMessageId,
      // Trace ids are not a business-page contract and must not preserve the former nested Trace link.
      responseStatus: omitTraceId(responseStatus),
      memorySections: profileSectionOrder.filter((section) => memorySections.has(section))
    });
  }

  // Records a complete Persona Chat turn atomically after reply status has been locked.
  async recordPersonaChatTurn(input: RecordPersonaChatTurnInput): Promise<RecordPersonaChatTurnResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await getChatSessionScope(client, input.workspaceId, input.sessionId);
      const userMessage = await insertChatMessage(client, {
        workspaceId: input.workspaceId,
        sessionId: input.sessionId,
        sender: "user",
        text: input.userMessageText,
        turnIndex: 0,
        ...(input.userMessageId === undefined ? {} : { messageId: input.userMessageId })
      });
      const toolCalls = await insertChatToolCalls(client, input, userMessage.id);
      requireReplyStatusToolCall(toolCalls, input.replyStatus);
      const trace = await insertChatTrace(client, input, userMessage.id, toolCalls.map((toolCall) => toolCall.id));
      // D3: intermediate loop turns land as trace-channel rows (turn_index 1..N) before the final
      // reply; the reply takes the next turn_index so it always sorts last within this transaction.
      const replyTurnIndex = await insertLoopMessages(client, input, trace.id, 1);
      const personaMessage = await insertChatMessage(client, {
        workspaceId: input.workspaceId,
        sessionId: input.sessionId,
        sender: "assistant",
        text: input.personaMessageText,
        replyStatus: input.replyStatus,
        traceId: trace.id,
        turnIndex: replyTurnIndex,
        ...(input.personaMessageId === undefined ? {} : { messageId: input.personaMessageId })
      });
      await touchChatSession(client, input.workspaceId, input.sessionId);
      await client.query("COMMIT");

      return { userMessage, personaMessage, toolCalls, trace };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Records a Persona Agent reply for an existing user message with DB-backed idempotency.
  async recordPersonaChatReplyForUserMessage(
    input: RecordPersonaChatReplyForUserMessageInput
  ): Promise<RecordPersonaChatReplyForUserMessageResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await getChatSessionScope(client, input.workspaceId, input.sessionId);
      const userMessage = await getUserMessageForUpdate(client, input);
      const existing = await getExistingReplyForUserMessage(client, input, userMessage);
      if (existing !== undefined) {
        await client.query("COMMIT");
        return existing;
      }

      const toolCalls = await insertChatToolCalls(client, input, userMessage.id);
      requireReplyStatusToolCall(toolCalls, input.replyStatus);
      const trace = await insertChatTrace(client, input, userMessage.id, toolCalls.map((toolCall) => toolCall.id));
      // D3: intermediate loop turns land as trace-channel rows (turn_index 1..N) before the final
      // reply. The idempotent short-circuit above (getExistingReplyForUserMessage) runs BEFORE this,
      // so a duplicate job never re-inserts loop rows.
      const replyTurnIndex = await insertLoopMessages(client, input, trace.id, 1);
      const personaMessage = await insertChatMessage(client, {
        workspaceId: input.workspaceId,
        sessionId: input.sessionId,
        sender: "assistant",
        text: input.personaMessageText,
        replyStatus: input.replyStatus,
        traceId: trace.id,
        turnIndex: replyTurnIndex,
        ...(input.personaMessageId === undefined ? {} : { messageId: input.personaMessageId })
      });
      await touchChatSession(client, input.workspaceId, input.sessionId);
      await client.query("COMMIT");

      return { status: "created", userMessage, personaMessage, toolCalls, trace };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

// Creates or refreshes the one Persona Agent row for a target role.
async function upsertPersonaAgentForRole(client: PoolClient, workspaceId: string, targetRoleId: string): Promise<string> {
  const result = await client.query<PersonaAgentRow>(
    `INSERT INTO persona_agents (id, workspace_id, target_role_id, display_name, status, settings)
     SELECT $3, wr.workspace_id, wr.id, wr.display_name, 'active', '{}'::jsonb
     FROM workspace_roles wr
     WHERE wr.workspace_id = $1 AND wr.id = $2 AND wr.profile_class = 'target'
     ON CONFLICT (workspace_id, target_role_id) DO UPDATE
       SET display_name = EXCLUDED.display_name,
           status = 'active',
           updated_at = now()
     RETURNING id`,
    [workspaceId, targetRoleId, prefixedId("persona_agent")]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new PersonaChatTraceRepositoryError("TARGET_ROLE_NOT_FOUND", `Target role '${targetRoleId}' was not found.`);
  }

  return row.id;
}

// Verifies an explicit commit belongs to the target role.
async function assertPersonaCommitExists(client: PoolClient, workspaceId: string, targetRoleId: string, commitId: string): Promise<void> {
  const result = await client.query<{ id: string }>(
    `SELECT id FROM persona_version_commits WHERE workspace_id = $1 AND target_role_id = $2 AND id = $3`,
    [workspaceId, targetRoleId, commitId]
  );
  if (result.rows[0] === undefined) {
    throw new PersonaChatTraceRepositoryError("PERSONA_COMMIT_NOT_FOUND", `Persona commit '${commitId}' was not found.`);
  }
}

// Inserts a Persona Chat session row.
async function insertPersonaChatSession(
  client: PoolClient,
  input: StartPersonaChatSessionInput,
  personaAgentId: string
): Promise<PersonaChatSession> {
  const interlocutorMode = input.interlocutorMode ?? "self";
  // E6: a self session without an explicit counterpart binds to the workspace's user_self role
  // when one exists (identity anchor from E5); roleplay counterparts must reference an existing
  // registry role in this workspace.
  let counterpartRoleId = input.counterpartRoleId ?? null;
  if (counterpartRoleId === null && interlocutorMode === "self") {
    const selfRole = await client.query<{ id: string }>(
      `SELECT id FROM workspace_roles WHERE workspace_id = $1 AND identity_kind = 'user_self' LIMIT 1`,
      [input.workspaceId]
    );
    counterpartRoleId = selfRole.rows[0]?.id ?? null;
  }
  if (counterpartRoleId !== null) {
    const counterpart = await client.query<{ id: string }>(`SELECT id FROM workspace_roles WHERE workspace_id = $1 AND id = $2`, [
      input.workspaceId,
      counterpartRoleId
    ]);
    if (counterpart.rows[0] === undefined) {
      throw new PersonaChatTraceRepositoryError("COUNTERPART_ROLE_NOT_FOUND", `Counterpart role '${counterpartRoleId}' was not found in the workspace.`);
    }
  }
  const result = await client.query<PersonaChatSessionRow>(
    `INSERT INTO persona_chat_sessions
       (id, workspace_id, persona_agent_id, target_role_id, default_commit_id, status, title, interlocutor_mode, counterpart_role_id)
     VALUES ($1, $2, $3, $4, $5, 'active', $6, $7, $8)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       persona_agent_id AS "personaAgentId",
       target_role_id AS "targetRoleId",
       default_commit_id AS "defaultCommitId",
       status,
       title,
       summary,
       interlocutor_mode AS "interlocutorMode",
       counterpart_role_id AS "counterpartRoleId",
       created_at AS "createdAt",
       updated_at AS "updatedAt"`,
    [
      input.sessionId ?? prefixedId("chat_session"),
      input.workspaceId,
      personaAgentId,
      input.targetRoleId,
      input.defaultCommitId ?? null,
      input.title ?? null,
      interlocutorMode,
      counterpartRoleId
    ]
  );

  return mapPersonaChatSessionRow(requiredFirstRow(result.rows, "persona chat session insert"));
}

// Reads session scope and verifies workspace ownership.
async function getChatSessionScope(client: PoolClient, workspaceId: string, sessionId: string): Promise<PersonaChatSessionScopeRow> {
  const result = await client.query<PersonaChatSessionScopeRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       persona_agent_id AS "personaAgentId",
       target_role_id AS "targetRoleId",
       default_commit_id AS "defaultCommitId",
       status,
       title,
       summary,
       interlocutor_mode AS "interlocutorMode",
       counterpart_role_id AS "counterpartRoleId",
       created_at AS "createdAt",
       updated_at AS "updatedAt"
     FROM persona_chat_sessions
     WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, sessionId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new PersonaChatTraceRepositoryError("CHAT_SESSION_NOT_FOUND", `Persona Chat session '${sessionId}' was not found.`);
  }

  return row;
}

// Verifies a session is active and has a usable target PersonaDocument commit.
async function assertSessionCanAcceptUserMessages(client: PoolClient, workspaceId: string, sessionId: string): Promise<void> {
  const result = await client.query<{ status: string; profileClass: string; resolvedCommitId: string | null }>(
    `SELECT
       pcs.status,
       wr.profile_class AS "profileClass",
       COALESCE(pcs.default_commit_id, ph.active_commit_id) AS "resolvedCommitId"
     FROM persona_chat_sessions pcs
     JOIN workspace_roles wr
       ON wr.workspace_id = pcs.workspace_id
      AND wr.id = pcs.target_role_id
     LEFT JOIN persona_heads ph
       ON ph.workspace_id = pcs.workspace_id
      AND ph.target_role_id = pcs.target_role_id
     WHERE pcs.workspace_id = $1 AND pcs.id = $2`,
    [workspaceId, sessionId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new PersonaChatTraceRepositoryError("CHAT_SESSION_NOT_FOUND", `Persona Chat session '${sessionId}' was not found.`);
  }
  if (row.status !== "active") {
    throw new PersonaChatTraceRepositoryError("PERSONA_CHAT_SESSION_NOT_ACTIVE", `Persona Chat session '${sessionId}' is not active.`);
  }
  if (row.profileClass !== "target" || row.resolvedCommitId === null) {
    throw new PersonaChatTraceRepositoryError("PERSONA_CHAT_TARGET_NOT_READY", `Persona Chat session '${sessionId}' has no active target PersonaDocument.`);
  }
}

// Verifies a requested response-status message belongs to the workspace-scoped session.
async function assertUserMessageExists(client: PoolClient, input: GetPersonaChatResponseStatusInput): Promise<void> {
  const result = await client.query<{ id: string }>(
    `SELECT id
     FROM persona_chat_messages
     WHERE workspace_id = $1 AND session_id = $2 AND id = $3 AND sender = 'user'`,
    [input.workspaceId, input.sessionId, input.userMessageId]
  );
  if (result.rows[0] === undefined) {
    throw new PersonaChatTraceRepositoryError("CHAT_MESSAGE_NOT_FOUND", `Persona Chat user message '${input.userMessageId}' was not found.`);
  }
}

// Locks and reads an existing user-authored message before reply generation persistence.
async function getUserMessageForUpdate(
  client: PoolClient,
  input: { workspaceId: string; sessionId: string; userMessageId: string }
): Promise<PersonaChatMessage> {
  const result = await client.query<PersonaChatMessageDbRow>(
    `SELECT${personaChatMessageSelectColumns}
     FROM persona_chat_messages
     WHERE workspace_id = $1 AND session_id = $2 AND id = $3 AND sender = 'user'
     FOR UPDATE`,
    [input.workspaceId, input.sessionId, input.userMessageId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new PersonaChatTraceRepositoryError("CHAT_MESSAGE_NOT_FOUND", `Persona Chat user message '${input.userMessageId}' was not found.`);
  }

  return mapPersonaChatMessageDbRow(row);
}

// Inserts one immutable chat message row. Chat rows default to channel "chat" / contentKind "text"
// / payload NULL; the S2 intermediate-turn writer (insertLoopMessages) fills the channel "trace" /
// tool_use / tool_result / turnIndex seams for retrieval-loop rows.
async function insertChatMessage(
  client: PoolClient,
  input: {
    workspaceId: string;
    sessionId: string;
    messageId?: string;
    sender: PersonaChatSender;
    channel?: PersonaChatChannel;
    contentKind?: "text" | "tool_use" | "tool_result";
    text?: string | null;
    payload?: unknown;
    turnIndex?: number;
    replyStatus?: PersonaReplyStatus;
    traceId?: string;
  }
): Promise<PersonaChatMessage> {
  const result = await client.query<PersonaChatMessageDbRow>(
    `INSERT INTO persona_chat_messages
       (id, workspace_id, session_id, sender, channel, content_kind, text, payload, turn_index, reply_status, trace_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
     RETURNING${personaChatMessageSelectColumns}`,
    [
      input.messageId ?? prefixedId("chat_message"),
      input.workspaceId,
      input.sessionId,
      input.sender,
      input.channel ?? "chat",
      input.contentKind ?? "text",
      input.text ?? null,
      input.payload === undefined ? null : JSON.stringify(input.payload),
      input.turnIndex ?? 0,
      input.replyStatus ?? null,
      input.traceId ?? null
    ]
  );

  return mapPersonaChatMessageDbRow(requiredFirstRow(result.rows, "persona chat message insert"));
}

// Inserts the retrieval-loop intermediate turns as trace-channel rows starting at startTurnIndex,
// returning the next available turn_index (used for the final reply so it sorts last). D3: channel
// is always 'trace', every row is tagged with the current trace id for trace-console alignment.
async function insertLoopMessages(
  client: PoolClient,
  input: { workspaceId: string; sessionId: string; loopMessages?: PersonaChatLoopMessageInput[] },
  traceId: string,
  startTurnIndex: number
): Promise<number> {
  const loopMessages = input.loopMessages ?? [];
  let turnIndex = startTurnIndex;
  for (const loopMessage of loopMessages) {
    const columns = splitLoopMessageContent(loopMessage.content);
    await insertChatMessage(client, {
      workspaceId: input.workspaceId,
      sessionId: input.sessionId,
      sender: loopMessage.sender,
      channel: "trace",
      contentKind: columns.contentKind,
      text: columns.text,
      payload: columns.payload,
      turnIndex,
      traceId
    });
    turnIndex += 1;
  }

  return turnIndex;
}

// Splits a content union into the persona_chat_messages content_kind/text/payload columns (§3.2).
function splitLoopMessageContent(content: PersonaChatMessageContent): {
  contentKind: "text" | "tool_use" | "tool_result";
  text: string | null;
  payload: unknown;
} {
  if (content.kind === "text") {
    return { contentKind: "text", text: content.text, payload: null };
  }
  if (content.kind === "tool_use") {
    return {
      contentKind: "tool_use",
      text: content.text ?? null,
      payload: { toolCalls: content.toolCalls }
    };
  }

  return {
    contentKind: "tool_result",
    text: null,
    payload: {
      toolCallId: content.toolCallId,
      toolName: content.toolName,
      toolKind: content.toolKind,
      status: content.status,
      summary: content.summary
    }
  };
}

// Inserts a durable queue outbox intent for the future chat-response worker.
async function insertChatResponseOutbox(
  client: PoolClient,
  workspaceId: string,
  sessionId: string,
  userMessageId: string
): Promise<PersonaChatOutboxSummary> {
  const task = generatePersonaChatReplyTaskSchema.parse({
    queueName: "chat-response",
    jobName: "generate_persona_chat_reply",
    payload: {
      workspaceId,
      sessionId,
      userMessageId
    }
  });
  const idempotencyKey = chatResponseIdempotencyKey(sessionId, userMessageId);
  const result = await client.query<PersonaChatOutboxRow>(
    `INSERT INTO queue_outbox (id, workspace_id, queue_name, job_name, job_id, payload, status)
     VALUES ($1, $2, 'chat-response', 'generate_persona_chat_reply', $3, $4::jsonb, 'pending')
     RETURNING id, queue_name AS "queueName", job_name AS "jobName", job_id AS "jobId"`,
    [prefixedId("outbox"), workspaceId, deterministicChatResponseJobId(sessionId, userMessageId), JSON.stringify(task.payload)]
  );

  return personaChatOutboxSummarySchema.parse({
    ...requiredFirstRow(result.rows, "chat response outbox insert"),
    idempotencyKey
  });
}

// Inserts all Persona Chat tool calls for one user message.
async function insertChatToolCalls(
  client: PoolClient,
  input: PersonaChatTraceInsertInput,
  userMessageId: string
): Promise<PersonaChatToolCall[]> {
  const rows: PersonaChatToolCall[] = [];
  for (const toolCall of input.toolCalls) {
    const result = await client.query<PersonaChatToolCallRow>(
      `INSERT INTO persona_chat_tool_calls
         (id, workspace_id, session_id, user_message_id, tool_name, tool_kind, input_summary, output_summary, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)
       RETURNING
         id,
         workspace_id AS "workspaceId",
         session_id AS "sessionId",
         user_message_id AS "userMessageId",
         tool_name AS "toolName",
         tool_kind AS "toolKind",
         input_summary AS "inputSummary",
         output_summary AS "outputSummary",
         status,
         created_at AS "createdAt"`,
      [
        toolCall.id ?? prefixedId("chat_tool_call"),
        input.workspaceId,
        input.sessionId,
        userMessageId,
        toolCall.toolName,
        toolCall.toolKind,
        JSON.stringify(toolCall.inputSummary),
        JSON.stringify(toolCall.outputSummary),
        toolCall.status
      ]
    );
    rows.push(mapPersonaChatToolCallRow(requiredFirstRow(result.rows, "persona chat tool call insert")));
  }

  return rows;
}

// Verifies the mandatory reply-status tool call produced the saved reply status.
function requireReplyStatusToolCall(toolCalls: PersonaChatToolCall[], replyStatus: PersonaReplyStatus): void {
  const statusToolCall = toolCalls.find(
    (toolCall) => toolCall.toolName === "assess_persona_reply_status" && toolCall.toolKind === "reply_status" && toolCall.status === "succeeded"
  );
  if (statusToolCall === undefined) {
    throw new PersonaChatTraceRepositoryError("REPLY_STATUS_TOOLCALL_MISSING", "Persona Chat turn is missing assess_persona_reply_status.");
  }
  if (statusToolCall.outputSummary.status !== replyStatus) {
    throw new PersonaChatTraceRepositoryError("REPLY_STATUS_MISMATCH", "Saved reply status must match assess_persona_reply_status output.");
  }
}

// Inserts the immutable chat trace row.
async function insertChatTrace(
  client: PoolClient,
  input: PersonaChatTraceInsertInput,
  userMessageId: string,
  toolCallTraceIds: string[]
): Promise<PersonaChatTrace> {
  const result = await client.query<PersonaChatTraceRow>(
    `INSERT INTO persona_chat_traces
       (id, workspace_id, session_id, user_message_id, target_role_ids, used_persona_commit_ids, used_profile_block_ids, tool_call_trace_ids, reply_status, strategy, fallback_reason, rounds, stop_reason, model_ref, prompt_version, policy_version)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       session_id AS "sessionId",
       user_message_id AS "userMessageId",
       target_role_ids AS "targetRoleIds",
       used_persona_commit_ids AS "usedPersonaCommitIds",
       used_profile_block_ids AS "usedProfileBlockIds",
       tool_call_trace_ids AS "toolCallTraceIds",
       reply_status AS "replyStatus",
       strategy,
       fallback_reason AS "fallbackReason",
       rounds,
       stop_reason AS "stopReason",
       created_at AS "createdAt"`,
    [
      input.traceId ?? prefixedId("chat_trace"),
      input.workspaceId,
      input.sessionId,
      userMessageId,
      JSON.stringify(input.targetRoleIds),
      JSON.stringify(input.usedPersonaCommitIds),
      JSON.stringify(input.usedProfileBlockIds),
      JSON.stringify(toolCallTraceIds),
      input.replyStatus,
      input.strategy ?? null,
      input.fallbackReason ?? null,
      input.rounds ?? null,
      input.stopReason ?? null,
      input.modelRef ?? null,
      input.promptVersion,
      input.policyVersion
    ]
  );

  return mapPersonaChatTraceRow(requiredFirstRow(result.rows, "persona chat trace insert"));
}

// Returns an existing completed reply for one user message to make duplicate jobs idempotent.
async function getExistingReplyForUserMessage(
  client: PoolClient,
  input: RecordPersonaChatReplyForUserMessageInput,
  userMessage: PersonaChatMessage
): Promise<RecordPersonaChatReplyForUserMessageResult | undefined> {
  const traceResult = await client.query<PersonaChatTraceRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       session_id AS "sessionId",
       user_message_id AS "userMessageId",
       target_role_ids AS "targetRoleIds",
       used_persona_commit_ids AS "usedPersonaCommitIds",
       used_profile_block_ids AS "usedProfileBlockIds",
       tool_call_trace_ids AS "toolCallTraceIds",
       reply_status AS "replyStatus",
       strategy,
       fallback_reason AS "fallbackReason",
       rounds,
       stop_reason AS "stopReason",
       created_at AS "createdAt"
     FROM persona_chat_traces
     WHERE workspace_id = $1 AND session_id = $2 AND user_message_id = $3
     ORDER BY created_at ASC, id ASC
     LIMIT 1`,
    [input.workspaceId, input.sessionId, input.userMessageId]
  );
  const traceRow = traceResult.rows[0];
  if (traceRow === undefined) {
    return undefined;
  }

  const trace = mapPersonaChatTraceRow(traceRow);
  const personaMessageResult = await client.query<PersonaChatMessageDbRow>(
    `SELECT${personaChatMessageSelectColumns}
     FROM persona_chat_messages
     WHERE workspace_id = $1
       AND session_id = $2
       AND trace_id = $3
       AND sender = 'assistant'
       AND channel = 'chat'
     ORDER BY created_at ASC, turn_index ASC, id ASC
     LIMIT 1`,
    [input.workspaceId, input.sessionId, trace.id]
  );
  const personaMessageRow = personaMessageResult.rows[0];
  if (personaMessageRow === undefined) {
    return undefined;
  }

  return {
    status: "already_completed",
    userMessage,
    personaMessage: mapPersonaChatMessageDbRow(personaMessageRow),
    toolCalls: await listChatToolCallsByIds(client, trace.toolCallTraceIds),
    trace
  };
}

// Reads tool call rows by stored trace id order.
async function listChatToolCallsByIds(client: PoolClient, toolCallTraceIds: string[]): Promise<PersonaChatToolCall[]> {
  if (toolCallTraceIds.length === 0) {
    return [];
  }
  const result = await client.query<PersonaChatToolCallRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       session_id AS "sessionId",
       user_message_id AS "userMessageId",
       tool_name AS "toolName",
       tool_kind AS "toolKind",
       input_summary AS "inputSummary",
       output_summary AS "outputSummary",
       status,
       created_at AS "createdAt"
     FROM persona_chat_tool_calls
     WHERE id = ANY($1::text[])
     ORDER BY array_position($1::text[], id)`,
    [toolCallTraceIds]
  );

  return result.rows.map(mapPersonaChatToolCallRow);
}

// Refreshes session updated_at after a turn is persisted.
async function touchChatSession(client: PoolClient, workspaceId: string, sessionId: string): Promise<void> {
  await client.query("UPDATE persona_chat_sessions SET updated_at = now() WHERE workspace_id = $1 AND id = $2", [workspaceId, sessionId]);
}

// Maps a PostgreSQL chat session row into the public DTO.
function mapPersonaChatSessionRow(row: PersonaChatSessionRow): PersonaChatSession {
  return personaChatSessionSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    personaAgentId: row.personaAgentId,
    targetRoleId: row.targetRoleId,
    ...(row.defaultCommitId === null ? {} : { defaultCommitId: row.defaultCommitId }),
    status: row.status,
    ...(row.title === null ? {} : { title: row.title }),
    ...(row.summary === null ? {} : { summary: row.summary }),
    interlocutorMode: row.interlocutorMode,
    ...(row.counterpartRoleId === null ? {} : { counterpartRoleId: row.counterpartRoleId }),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

// Maps a PostgreSQL session detail row into the public read-model DTO.
function mapPersonaChatSessionDetailRow(row: PersonaChatSessionDetailRow): PersonaChatSessionDetailResponse {
  const session = mapPersonaChatSessionRow(row);
  const hasActivePersonaDocument = row.activeCommitId !== null;

  return personaChatSessionDetailResponseSchema.parse({
    session,
    ...(session.counterpartRoleId === undefined || row.counterpartDisplayName === null
      ? {}
      : { counterpartRole: { id: session.counterpartRoleId, displayName: row.counterpartDisplayName } }),
    targetRole: {
      id: row.targetRoleId,
      workspaceId: row.workspaceId,
      displayName: row.targetDisplayName,
      note: row.targetNote,
      hasActivePersonaDocument,
      ...(row.activeCommitId === null ? {} : { activeCommitId: row.activeCommitId }),
      ...(row.activeCommitNumber === null ? {} : { activeCommitNumber: row.activeCommitNumber }),
      ...(row.activeCommitCreatedAt === null ? {} : { activeCommitCreatedAt: row.activeCommitCreatedAt.toISOString() }),
      createdAt: row.targetCreatedAt.toISOString(),
      updatedAt: row.targetUpdatedAt.toISOString()
    },
    ...(session.defaultCommitId === undefined ? {} : { defaultCommitId: session.defaultCommitId }),
    ...(row.activeCommitNumber === null ? {} : { activeCommitNumber: row.activeCommitNumber }),
    ...(row.activeCommitCreatedAt === null ? {} : { activeCommitCreatedAt: row.activeCommitCreatedAt.toISOString() })
  });
}

// Maps stored trace/outbox evidence into the user-message response status DTO.
function mapPersonaChatResponseStatusRow(
  sessionId: string,
  userMessageId: string,
  row: PersonaChatResponseStatusRow
): PersonaChatResponseStatus {
  if (row.personaMessageId !== null || row.traceId !== null) {
    return personaChatResponseStatusSchema.parse({
      sessionId,
      userMessageId,
      status: "completed",
      ...(row.personaMessageId === null ? {} : { personaMessageId: row.personaMessageId }),
      ...(row.traceId === null ? {} : { traceId: row.traceId })
    });
  }
  if (row.outboxStatus === "failed_final") {
    return personaChatResponseStatusSchema.parse({
      sessionId,
      userMessageId,
      status: "failed",
      failureCode: row.lastErrorRedacted ?? "CHAT_RESPONSE_FAILED"
    });
  }

  return personaChatResponseStatusSchema.parse({
    sessionId,
    userMessageId,
    status: "pending"
  });
}

const profileSectionOrder = [
  "role_profile",
  "dialogue_style",
  "decision_action",
  "relationship_memory",
  "topic_memory"
] as const satisfies readonly ProfileSection[];

// Derives the five safe memory-domain labels from persisted tool metadata. It intentionally avoids
// returning the underlying tool-call input/output summaries to the business page.
function memorySectionsForToolCall(toolName: string, inputSummary: Record<string, unknown>): ProfileSection[] {
  const sections = new Set<ProfileSection>();
  const declared = inputSummary.sections;
  if (Array.isArray(declared)) {
    for (const item of declared) {
      if (isProfileSection(item)) {
        sections.add(item);
      }
    }
  }
  if (isProfileSection(inputSummary.section)) {
    sections.add(inputSummary.section);
  }
  if (toolName === "fetch_persona_identity") {
    sections.add("role_profile");
    sections.add("dialogue_style");
  } else if (toolName.includes("relationship")) {
    sections.add("relationship_memory");
  } else if (toolName.includes("topic")) {
    sections.add("topic_memory");
  } else if (toolName.includes("decision")) {
    sections.add("decision_action");
  }
  return profileSectionOrder.filter((section) => sections.has(section));
}

function isProfileSection(value: unknown): value is ProfileSection {
  return typeof value === "string" && (profileSectionOrder as readonly string[]).includes(value);
}

function omitTraceId(status: PersonaChatResponseStatus): PersonaChatResponseStatus {
  const { traceId: _traceId, ...businessStatus } = status;
  return businessStatus;
}

// Maps a PostgreSQL chat tool call row into the public DTO.
function mapPersonaChatToolCallRow(row: PersonaChatToolCallRow): PersonaChatToolCall {
  return personaChatToolCallSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    sessionId: row.sessionId,
    ...(row.userMessageId === null ? {} : { userMessageId: row.userMessageId }),
    toolName: row.toolName,
    toolKind: row.toolKind,
    inputSummary: parseRecord(row.inputSummary),
    outputSummary: parseRecord(row.outputSummary),
    status: row.status,
    createdAt: row.createdAt.toISOString()
  });
}

// Maps a PostgreSQL chat trace row into the public DTO.
function mapPersonaChatTraceRow(row: PersonaChatTraceRow): PersonaChatTrace {
  return personaChatTraceSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    sessionId: row.sessionId,
    userMessageId: row.userMessageId,
    targetRoleIds: parseStringArray(row.targetRoleIds),
    usedPersonaCommitIds: parseStringArray(row.usedPersonaCommitIds),
    usedProfileBlockIds: parseStringArray(row.usedProfileBlockIds),
    toolCallTraceIds: parseStringArray(row.toolCallTraceIds),
    replyStatus: row.replyStatus,
    ...(row.strategy === null ? {} : { strategy: row.strategy }),
    ...(row.fallbackReason === null ? {} : { fallbackReason: row.fallbackReason }),
    ...(row.rounds === null ? {} : { rounds: row.rounds }),
    ...(row.stopReason === null ? {} : { stopReason: row.stopReason }),
    createdAt: row.createdAt.toISOString()
  });
}

// Parses JSONB arrays from pg into string arrays.
function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

// Parses JSONB objects from pg into records.
function parseRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

// Returns the first row or fails loudly for impossible empty RETURNING results.
function requiredFirstRow<Row>(rows: Row[], context: string): Row {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`Expected ${context} to return a row.`);
  }

  return row;
}

// Generates repository-owned ids with stable semantic prefixes.
function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// Builds the idempotency key shared with the worker queue registry for chat replies.
function chatResponseIdempotencyKey(sessionId: string, userMessageId: string): string {
  return `chat:${sessionId}:${userMessageId}`;
}

// Builds the deterministic job id for queue_outbox without importing worker runtime code.
function deterministicChatResponseJobId(sessionId: string, userMessageId: string): string {
  const digest = createHash("sha256").update(chatResponseIdempotencyKey(sessionId, userMessageId)).digest("hex").slice(0, 32);
  return `pm_chat_response_${digest}`;
}
