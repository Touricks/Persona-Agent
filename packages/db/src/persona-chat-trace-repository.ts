// Repository for Persona Chat sessions, messages, tool calls, and trace persistence.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  personaChatMessageSchema,
  personaChatSessionSchema,
  personaChatToolCallSchema,
  personaChatTraceSchema,
  type PersonaChatMessage,
  type PersonaChatSession,
  type PersonaChatToolCall,
  type PersonaChatToolCallStatus,
  type PersonaChatToolKind,
  type PersonaChatTrace,
  type PersonaReplyStatus
} from "@persona-memory/contracts";

export type PersonaChatTraceRepositoryErrorCode =
  | "CHAT_SESSION_NOT_FOUND"
  | "TARGET_ROLE_NOT_FOUND"
  | "PERSONA_COMMIT_NOT_FOUND"
  | "REPLY_STATUS_TOOLCALL_MISSING"
  | "REPLY_STATUS_MISMATCH";

export interface StartPersonaChatSessionInput {
  workspaceId: string;
  targetRoleId: string;
  defaultCommitId?: string;
  title?: string;
  sessionId?: string;
}

export interface RecordPersonaChatToolCallInput {
  id?: string;
  toolName: string;
  toolKind: PersonaChatToolKind;
  inputSummary: Record<string, unknown>;
  outputSummary: Record<string, unknown>;
  status: PersonaChatToolCallStatus;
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
  replyStatus: PersonaReplyStatus;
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
  createdAt: Date;
  updatedAt: Date;
}

interface PersonaChatSessionScopeRow extends PersonaChatSessionRow {
  targetRoleId: string;
}

interface PersonaChatMessageRow {
  id: string;
  sessionId: string;
  sender: "user" | "persona_agent" | "assistant_system";
  text: string;
  replyStatus: PersonaReplyStatus | null;
  createdAt: Date;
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
        ...(input.userMessageId === undefined ? {} : { messageId: input.userMessageId })
      });
      const toolCalls = await insertChatToolCalls(client, input, userMessage.id);
      requireReplyStatusToolCall(toolCalls, input.replyStatus);
      const trace = await insertChatTrace(client, input, userMessage.id, toolCalls.map((toolCall) => toolCall.id));
      const personaMessage = await insertChatMessage(client, {
        workspaceId: input.workspaceId,
        sessionId: input.sessionId,
        sender: "persona_agent",
        text: input.personaMessageText,
        replyStatus: input.replyStatus,
        traceId: trace.id,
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
  const result = await client.query<PersonaChatSessionRow>(
    `INSERT INTO persona_chat_sessions
       (id, workspace_id, persona_agent_id, target_role_id, default_commit_id, status, title)
     VALUES ($1, $2, $3, $4, $5, 'active', $6)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       persona_agent_id AS "personaAgentId",
       target_role_id AS "targetRoleId",
       default_commit_id AS "defaultCommitId",
       status,
       title,
       created_at AS "createdAt",
       updated_at AS "updatedAt"`,
    [input.sessionId ?? prefixedId("chat_session"), input.workspaceId, personaAgentId, input.targetRoleId, input.defaultCommitId ?? null, input.title ?? null]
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

// Inserts one immutable chat message row.
async function insertChatMessage(
  client: PoolClient,
  input: {
    workspaceId: string;
    sessionId: string;
    messageId?: string;
    sender: "user" | "persona_agent" | "assistant_system";
    text: string;
    replyStatus?: PersonaReplyStatus;
    traceId?: string;
  }
): Promise<PersonaChatMessage> {
  const result = await client.query<PersonaChatMessageRow>(
    `INSERT INTO persona_chat_messages
       (id, workspace_id, session_id, sender, text, reply_status, trace_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING
       id,
       session_id AS "sessionId",
       sender,
       text,
       reply_status AS "replyStatus",
       created_at AS "createdAt"`,
    [
      input.messageId ?? prefixedId("chat_message"),
      input.workspaceId,
      input.sessionId,
      input.sender,
      input.text,
      input.replyStatus ?? null,
      input.traceId ?? null
    ]
  );

  return mapPersonaChatMessageRow(requiredFirstRow(result.rows, "persona chat message insert"));
}

// Inserts all Persona Chat tool calls for one user message.
async function insertChatToolCalls(
  client: PoolClient,
  input: RecordPersonaChatTurnInput,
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
  input: RecordPersonaChatTurnInput,
  userMessageId: string,
  toolCallTraceIds: string[]
): Promise<PersonaChatTrace> {
  const result = await client.query<PersonaChatTraceRow>(
    `INSERT INTO persona_chat_traces
       (id, workspace_id, session_id, user_message_id, target_role_ids, used_persona_commit_ids, used_profile_block_ids, tool_call_trace_ids, reply_status, model_ref, prompt_version, policy_version)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, $12)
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
      input.modelRef ?? null,
      input.promptVersion,
      input.policyVersion
    ]
  );

  return mapPersonaChatTraceRow(requiredFirstRow(result.rows, "persona chat trace insert"));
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
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

// Maps a PostgreSQL chat message row into the public DTO.
function mapPersonaChatMessageRow(row: PersonaChatMessageRow): PersonaChatMessage {
  return personaChatMessageSchema.parse({
    id: row.id,
    sessionId: row.sessionId,
    sender: row.sender,
    text: row.text,
    ...(row.replyStatus === null ? {} : { replyStatus: row.replyStatus }),
    createdAt: row.createdAt.toISOString()
  });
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
