// Repository for explicit Agent Chat transcript import into Profile Build workflow state.
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { PersonaChatMessageDbRow } from "./persona-chat-message-row";
import { findCopiedNGram } from "./chat-session-summary-guard";
import {
  agentChatTranscriptImportResultSchema,
  agentChatTranscriptSourceSchema,
  importQualityReportSchema,
  profileBuildOutboxSummarySchema,
  profileBuildRunSchema,
  profileBuildStepSchema,
  sourceDocumentSchema,
  speakerRoleBindingSchema,
  type AgentChatTranscriptImportRequest,
  type AgentChatTranscriptImportResult,
  type ImportQualityPayload,
  type ProfileBuildOutboxSummary,
  type ProfileBuildRun,
  type ProfileBuildStep,
  type SourceDocument,
  type SourceRetentionPolicy,
  type SpeakerRoleBinding
} from "@persona-memory/contracts";
import { startProfileBuildTaskSchema } from "@persona-memory/contracts/queue";

export type AgentChatTranscriptImportRepositoryErrorCode =
  | "CHAT_SESSION_NOT_FOUND"
  | "CHAT_SESSION_NOT_IMPORTABLE"
  | "CHAT_TRANSCRIPT_ALREADY_IMPORTED"
  | "ALLOWED_OWNER_ROLE_NOT_FOUND"
  | "ALLOWED_OWNER_ROLE_NOT_TARGET"
  | "SIMULATED_TARGET_IMPORT_FORBIDDEN"
  | "SESSION_TARGET_ROLE_NOT_IMPORTABLE"
  | "CHAT_TRANSCRIPT_EMPTY"
  | "CHAT_SUMMARY_GENERATION_FAILED"
  | "CHAT_SUMMARY_COPY_REJECTED"
  | "ROLEPLAY_SESSION_IMPORT_FORBIDDEN"
  | "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT";

export interface ImportAgentChatTranscriptInput extends AgentChatTranscriptImportRequest {
  workspaceId: string;
}

interface ChatSessionRow {
  id: string;
  workspaceId: string;
  targetRoleId: string;
  targetRoleDisplayName: string;
  status: "active" | "archived" | "imported" | "deleted";
  title: string | null;
  summary: string | null;
  interlocutorMode: "self" | "roleplay";
  createdAt: Date;
}

// E5 (ADR-003 A3): the session summarizer boundary. Interface lives here so packages/db stays
// provider-free; the Ark implementation is composed in by apps (packages/ai client). The summary
// is generated BEFORE the import transaction opens and written inside it — import succeeds only
// with a summary (typed failure otherwise, retryable).
export interface ChatSessionSummarizer {
  summarizeChatSession(input: {
    targetRoleDisplayName: string;
    sessionCreatedAt: string;
    sessionTitle?: string;
    messages: Array<{ speaker: "user" | "persona"; text: string }>;
  }): Promise<{ summaryText: string }>;
}

interface WorkspaceRolePolicyRow {
  id: string;
  displayName: string;
  profileClass: "target" | "context" | "other";
}

type ChatMessageRow = Pick<PersonaChatMessageDbRow, "id" | "sender" | "channel" | "text" | "createdAt">;

interface SourceDocumentRow {
  id: string;
  workspaceId: string;
  sourceKind: "agent_chat_transcript";
  filename: string | null;
  rawTextHash: string;
  retentionPolicy: SourceRetentionPolicy;
  parseStatus: "parsed" | "warning";
  lifecycleStatus: "staged";
  createdAt: Date;
}

interface ExistingSourceDocumentRow extends SourceDocumentRow {
  sourceManifest: Record<string, unknown>;
}

interface SourceSpeakerRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerLabel: "user" | "assistant";
  sampleText: string | null;
  messageCount: number;
  createdAt: Date;
}

interface SpeakerBindingRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  workspaceRoleId: string | null;
  action: "bind_existing_target" | "bind_existing_context";
  status: "confirmed";
  confirmedByUser: boolean;
  updatedAt: Date;
}

interface ProfileBuildRunRow {
  id: string;
  workspaceId: string;
  sourceDocumentIds: unknown;
  targetRoleIds: unknown;
  contextRoleIds: unknown;
  otherRoleIds: unknown;
  status: ProfileBuildRun["status"];
  policyVersion: string;
  promptVersion: string;
  modelRef: string | null;
  resultSummary: unknown;
  warnings: unknown;
  createdAt: Date;
  updatedAt: Date;
}

interface ProfileBuildStepRow {
  id: string;
  workspaceId: string;
  profileBuildRunId: string;
  stepName: string;
  status: ProfileBuildStep["status"];
  inputRef: unknown;
  outputSummary: unknown;
  errorSummary: unknown | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
}

interface ProfileBuildOutboxRow {
  id: string;
  queueName: "profile-build";
  jobName: "start_profile_build";
  jobId: string;
}

interface ImportTranscriptMessage {
  sourceMessageId: string;
  orderIndex: number;
  timestamp: Date;
  sourceSpeakerLabel: "user" | "assistant";
  text: string;
  sourceSpan: Record<string, unknown>;
}

interface BuiltTranscript {
  messages: ImportTranscriptMessage[];
  userMessageCount: number;
  assistantMessageCount: number;
  skippedTraceMessageCount: number;
}

export class AgentChatTranscriptImportRepositoryError extends Error {
  readonly code: AgentChatTranscriptImportRepositoryErrorCode;

  // Creates a typed chat transcript import error for API and worker mapping.
  constructor(code: AgentChatTranscriptImportRepositoryErrorCode, message: string) {
    super(message);
    this.name = "AgentChatTranscriptImportRepositoryError";
    this.code = code;
  }
}

export class AgentChatTranscriptImportRepository {
  private readonly pool: Pool;
  private readonly summarizer: ChatSessionSummarizer;

  // Creates an Agent Chat transcript import repository over a pg Pool with the required session
  // summarizer boundary (E5: import succeeds only with a generated summary).
  constructor(pool: Pool, dependencies: { chatSessionSummarizer: ChatSessionSummarizer }) {
    this.pool = pool;
    this.summarizer = dependencies.chatSessionSummarizer;
  }

  // Imports a chat transcript as a source and queues a user-owned Profile Build run.
  async importAgentChatTranscript(input: ImportAgentChatTranscriptInput): Promise<AgentChatTranscriptImportResult> {
    const client = await this.pool.connect();
    let inTransaction = false;
    try {
      // Segment 1 — pre-reads and validation, NO transaction held (E5 three-segment shape).
      const session = await getImportableChatSession(client, input.workspaceId, input.sessionId);
      // ADR-003 A2 (E6): roleplay sessions produce fictional evidence — the DATA layer refuses
      // deposition outright (UX hiding is only the first line; append-only entries make
      // contamination irreversible, so prevention here is the cheap moment).
      if (session.interlocutorMode === "roleplay") {
        throw new AgentChatTranscriptImportRepositoryError(
          "ROLEPLAY_SESSION_IMPORT_FORBIDDEN",
          `Persona Chat session '${input.sessionId}' is a roleplay session; roleplay conversations can never be deposited into memory.`
        );
      }
      const ownerRole = await getAllowedOwnerRole(client, input.workspaceId, input.allowedUpdateOwnerRoleId);
      assertOwnerCanReceiveChatImport(ownerRole, session);
      await assertSessionTargetCanBeContext(client, input.workspaceId, session.targetRoleId);
      const existingImport = await readExistingAgentChatTranscriptImport(client, input);
      if (existingImport !== undefined) {
        // Idempotent replay never re-generates: the stored summary rides back on the response.
        return agentChatTranscriptImportResultSchema.parse({
          ...existingImport,
          ...(session.summary === null ? {} : { sessionSummary: session.summary })
        });
      }
      const chatMessages = await listChatMessages(client, input.workspaceId, input.sessionId);
      const transcript = buildTranscriptMessages(input.workspaceId, input.sessionId, chatMessages);

      // Segment 2 — summary generation + anti-copy guard, still outside the transaction so a
      // provider failure leaves ZERO rows behind (ADR-003 A3: import succeeds only with summary).
      const sessionSummary = await this.generateSessionSummary(session, chatMessages);

      // Segment 3 — single write transaction (imports + session summary land atomically).
      await client.query("BEGIN");
      inTransaction = true;
      const sourceDocument = await insertChatTranscriptSourceDocument(client, input, session, transcript);
      const speakerRows = await insertChatTranscriptSpeakers(client, sourceDocument, transcript);
      await insertChatTranscriptCanonicalMessages(client, sourceDocument, transcript.messages);
      await insertChatTranscriptImportQuality(client, sourceDocument, transcript);
      const bindings = await insertChatTranscriptBindings(client, sourceDocument, speakerRows, ownerRole.id, session.targetRoleId);
      const profileBuild = await insertQueuedProfileBuild(client, input, sourceDocument.id, session.targetRoleId);
      await client.query(
        `UPDATE persona_chat_sessions SET summary = $1, updated_at = now() WHERE workspace_id = $2 AND id = $3`,
        [sessionSummary, input.workspaceId, input.sessionId]
      );
      await client.query("COMMIT");

      return agentChatTranscriptImportResultSchema.parse({
        transcriptSource: agentChatTranscriptSourceSchema.parse({
          sourceKind: "agent_chat_transcript",
          workspaceId: input.workspaceId,
          sessionId: input.sessionId,
          importPolicy: "user_messages_only_with_agent_context",
          allowedUpdateOwnerRoleId: input.allowedUpdateOwnerRoleId,
          createdAt: sourceDocument.createdAt
        }),
        sourceDocument,
        speakerBindings: bindings,
        canonicalMessageCount: transcript.messages.length,
        profileBuild,
        importPolicy: "user_messages_only_with_agent_context",
        sessionSummary
      });
    } catch (error) {
      if (inTransaction) {
        await client.query("ROLLBACK");
      }
      throw error;
    } finally {
      client.release();
    }
  }

  // E5: generates the session situational summary via the injected provider boundary and enforces
  // the anti-copy guard (no >=8-char verbatim run from any original message). Failures surface as
  // typed retryable errors BEFORE any import row is written.
  private async generateSessionSummary(session: ChatSessionRow, chatMessages: ChatMessageRow[]): Promise<string> {
    const summarizerMessages = chatMessages
      .filter((row) => row.channel === "chat" && (row.sender === "user" || row.sender === "assistant"))
      .map((row) => ({ speaker: row.sender === "user" ? ("user" as const) : ("persona" as const), text: row.text ?? "" }));
    let summaryText: string;
    try {
      const result = await this.summarizer.summarizeChatSession({
        targetRoleDisplayName: session.targetRoleDisplayName,
        sessionCreatedAt: session.createdAt.toISOString(),
        ...(session.title === null ? {} : { sessionTitle: session.title }),
        messages: summarizerMessages
      });
      summaryText = result.summaryText.trim();
    } catch (error) {
      throw new AgentChatTranscriptImportRepositoryError(
        "CHAT_SUMMARY_GENERATION_FAILED",
        `Session summary generation failed: ${error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200)}`
      );
    }
    if (summaryText.length === 0) {
      throw new AgentChatTranscriptImportRepositoryError("CHAT_SUMMARY_GENERATION_FAILED", "Session summary generation returned empty text.");
    }
    const copied = findCopiedNGram(summaryText, chatMessages.map((row) => row.text ?? ""));
    if (copied !== undefined) {
      throw new AgentChatTranscriptImportRepositoryError(
        "CHAT_SUMMARY_COPY_REJECTED",
        `Session summary copies a verbatim fragment from the original messages ('${copied}'); summaries must paraphrase.`
      );
    }

    return summaryText;
  }
}

// Reads an existing import for the same chat session so retries are idempotent.
async function readExistingAgentChatTranscriptImport(
  client: PoolClient,
  input: ImportAgentChatTranscriptInput
): Promise<AgentChatTranscriptImportResult | undefined> {
  const sourceResult = await client.query<ExistingSourceDocumentRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       source_kind AS "sourceKind",
       filename,
       raw_text_hash AS "rawTextHash",
       retention_policy AS "retentionPolicy",
       parse_status AS "parseStatus",
       lifecycle_status AS "lifecycleStatus",
       source_manifest AS "sourceManifest",
       created_at AS "createdAt"
     FROM source_documents
     WHERE workspace_id = $1
       AND source_kind = 'agent_chat_transcript'
       AND source_manifest->>'sessionId' = $2
       AND source_manifest->>'importPolicy' = 'user_messages_only_with_agent_context'
     ORDER BY created_at ASC, id ASC
     LIMIT 1`,
    [input.workspaceId, input.sessionId]
  );
  const sourceRow = sourceResult.rows[0];
  if (sourceRow === undefined) {
    return undefined;
  }

  const existingOwnerRoleId = typeof sourceRow.sourceManifest.allowedUpdateOwnerRoleId === "string" ? sourceRow.sourceManifest.allowedUpdateOwnerRoleId : "";
  if (existingOwnerRoleId !== input.allowedUpdateOwnerRoleId) {
    throw new AgentChatTranscriptImportRepositoryError(
      "CHAT_TRANSCRIPT_ALREADY_IMPORTED",
      `Persona Chat session '${input.sessionId}' was already imported for a different owner role.`
    );
  }

  const sourceDocument = mapSourceDocumentRow(sourceRow);
  const speakerBindings = await listExistingSpeakerBindings(client, input.workspaceId, sourceDocument.id);
  const canonicalMessageCount = await countExistingCanonicalMessages(client, input.workspaceId, sourceDocument.id);
  const profileBuild = await readExistingProfileBuild(client, input.workspaceId, sourceDocument.id);

  return agentChatTranscriptImportResultSchema.parse({
    transcriptSource: agentChatTranscriptSourceSchema.parse({
      sourceKind: "agent_chat_transcript",
      workspaceId: input.workspaceId,
      sessionId: input.sessionId,
      importPolicy: "user_messages_only_with_agent_context",
      allowedUpdateOwnerRoleId: input.allowedUpdateOwnerRoleId,
      createdAt: sourceDocument.createdAt
    }),
    sourceDocument,
    speakerBindings,
    canonicalMessageCount,
    profileBuild,
    importPolicy: "user_messages_only_with_agent_context"
  });
}

// Lists existing confirmed transcript speaker bindings for an idempotent import response.
async function listExistingSpeakerBindings(client: PoolClient, workspaceId: string, sourceDocumentId: string): Promise<SpeakerRoleBinding[]> {
  const result = await client.query<SpeakerBindingRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       source_document_id AS "sourceDocumentId",
       source_speaker_id AS "sourceSpeakerId",
       workspace_role_id AS "workspaceRoleId",
       action,
       status,
       confirmed_by_user AS "confirmedByUser",
       updated_at AS "updatedAt"
     FROM speaker_role_bindings
     WHERE workspace_id = $1 AND source_document_id = $2
     ORDER BY updated_at ASC, id ASC`,
    [workspaceId, sourceDocumentId]
  );

  return result.rows.map(mapSpeakerBindingRow);
}

// Counts existing canonical transcript messages for an idempotent import response.
async function countExistingCanonicalMessages(client: PoolClient, workspaceId: string, sourceDocumentId: string): Promise<number> {
  const result = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count
     FROM canonical_conversation_messages
     WHERE workspace_id = $1 AND source_document_id = $2`,
    [workspaceId, sourceDocumentId]
  );

  return requiredFirstRow(result.rows, "existing agent chat canonical message count").count;
}

// Reads the queued profile build created for an existing transcript import.
async function readExistingProfileBuild(
  client: PoolClient,
  workspaceId: string,
  sourceDocumentId: string
): Promise<AgentChatTranscriptImportResult["profileBuild"]> {
  const runResult = await client.query<ProfileBuildRunRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       source_document_ids AS "sourceDocumentIds",
       target_role_ids AS "targetRoleIds",
       context_role_ids AS "contextRoleIds",
       other_role_ids AS "otherRoleIds",
       status,
       policy_version AS "policyVersion",
       prompt_version AS "promptVersion",
       model_ref AS "modelRef",
       result_summary AS "resultSummary",
       warnings,
       created_at AS "createdAt",
       updated_at AS "updatedAt"
     FROM profile_build_runs
     WHERE workspace_id = $1 AND source_document_ids = to_jsonb(ARRAY[$2]::text[])
     ORDER BY created_at ASC, id ASC
     LIMIT 1`,
    [workspaceId, sourceDocumentId]
  );
  const run = mapProfileBuildRunRow(requiredFirstRow(runResult.rows, "existing agent chat profile build run"));
  const stepsResult = await client.query<ProfileBuildStepRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       step_name AS "stepName",
       status,
       input_ref AS "inputRef",
       output_summary AS "outputSummary",
       error_summary AS "errorSummary",
       started_at AS "startedAt",
       finished_at AS "finishedAt",
       created_at AS "createdAt"
     FROM profile_build_steps
     WHERE workspace_id = $1 AND profile_build_run_id = $2
     ORDER BY created_at ASC, id ASC`,
    [workspaceId, run.id]
  );
  const outboxResult = await client.query<ProfileBuildOutboxRow>(
    `SELECT
       id,
       queue_name AS "queueName",
       job_name AS "jobName",
       job_id AS "jobId"
     FROM queue_outbox
     WHERE workspace_id = $1
       AND queue_name = 'profile-build'
       AND job_name = 'start_profile_build'
       AND payload->>'profileBuildRunId' = $2
     ORDER BY created_at ASC, id ASC
     LIMIT 1`,
    [workspaceId, run.id]
  );

  return {
    run,
    steps: stepsResult.rows.map(mapProfileBuildStepRow),
    outbox: profileBuildOutboxSummarySchema.parse(requiredFirstRow(outboxResult.rows, "existing agent chat profile build outbox"))
  };
}

// Reads an importable Persona Chat session in the requested workspace.
async function getImportableChatSession(client: PoolClient, workspaceId: string, sessionId: string): Promise<ChatSessionRow> {
  const result = await client.query<ChatSessionRow>(
    `SELECT
       pcs.id,
       pcs.workspace_id AS "workspaceId",
       pcs.target_role_id AS "targetRoleId",
       wr.display_name AS "targetRoleDisplayName",
       pcs.status,
       pcs.title,
       pcs.summary,
       pcs.interlocutor_mode AS "interlocutorMode",
       pcs.created_at AS "createdAt"
     FROM persona_chat_sessions pcs
     JOIN workspace_roles wr ON wr.id = pcs.target_role_id
     WHERE pcs.workspace_id = $1 AND pcs.id = $2`,
    [workspaceId, sessionId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new AgentChatTranscriptImportRepositoryError("CHAT_SESSION_NOT_FOUND", `Persona Chat session '${sessionId}' was not found.`);
  }
  if (row.status === "deleted") {
    throw new AgentChatTranscriptImportRepositoryError("CHAT_SESSION_NOT_IMPORTABLE", `Persona Chat session '${sessionId}' is deleted.`);
  }

  return row;
}

// Reads and validates the user-owned role selected as the only profile-build target.
async function getAllowedOwnerRole(client: PoolClient, workspaceId: string, roleId: string): Promise<WorkspaceRolePolicyRow> {
  const result = await client.query<WorkspaceRolePolicyRow>(
    `SELECT id, display_name AS "displayName", profile_class AS "profileClass"
     FROM workspace_roles
     WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, roleId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new AgentChatTranscriptImportRepositoryError("ALLOWED_OWNER_ROLE_NOT_FOUND", `Allowed owner role '${roleId}' was not found.`);
  }

  return row;
}

// Rejects imports that would update the simulated Persona Agent target or a non-target owner.
function assertOwnerCanReceiveChatImport(ownerRole: WorkspaceRolePolicyRow, session: ChatSessionRow): void {
  if (ownerRole.profileClass !== "target") {
    throw new AgentChatTranscriptImportRepositoryError("ALLOWED_OWNER_ROLE_NOT_TARGET", `Allowed owner role '${ownerRole.id}' is not target-classified.`);
  }
  if (ownerRole.id === session.targetRoleId) {
    throw new AgentChatTranscriptImportRepositoryError(
      "SIMULATED_TARGET_IMPORT_FORBIDDEN",
      "Agent chat transcript import cannot update the simulated Persona Agent target profile."
    );
  }
}

// Confirms the Persona Agent target role can be used as relationship context only.
async function assertSessionTargetCanBeContext(client: PoolClient, workspaceId: string, roleId: string): Promise<void> {
  const result = await client.query<WorkspaceRolePolicyRow>(
    `SELECT id, display_name AS "displayName", profile_class AS "profileClass"
     FROM workspace_roles
     WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, roleId]
  );
  const row = result.rows[0];
  if (row === undefined || row.profileClass === "other") {
    throw new AgentChatTranscriptImportRepositoryError("SESSION_TARGET_ROLE_NOT_IMPORTABLE", `Session target role '${roleId}' cannot be import context.`);
  }
}

// Lists persisted chat messages in stable transcript order.
async function listChatMessages(client: PoolClient, workspaceId: string, sessionId: string): Promise<ChatMessageRow[]> {
  const result = await client.query<ChatMessageRow>(
    `SELECT
       id,
       sender,
       channel,
       text,
       created_at AS "createdAt"
     FROM persona_chat_messages
     WHERE workspace_id = $1 AND session_id = $2
     ORDER BY created_at ASC, turn_index ASC, id ASC`,
    [workspaceId, sessionId]
  );

  return result.rows;
}

// Converts chat rows into an import source transcript. Only chat-channel user/assistant rows carry
// deposition evidence; trace-channel intermediate turns (retrieval loop) are skipped.
function buildTranscriptMessages(workspaceId: string, sessionId: string, rows: ChatMessageRow[]): BuiltTranscript {
  const messages: ImportTranscriptMessage[] = [];
  let skippedTraceMessageCount = 0;
  for (const row of rows) {
    const speakerLabel = chatTranscriptSpeakerLabel(row);
    if (speakerLabel === undefined || row.text === null) {
      skippedTraceMessageCount += 1;
      continue;
    }
    messages.push({
      sourceMessageId: row.id,
      orderIndex: messages.length,
      timestamp: row.createdAt,
      sourceSpeakerLabel: speakerLabel,
      text: row.text,
      sourceSpan: {
        workspaceId,
        sessionId,
        chatMessageId: row.id,
        sender: row.sender
      }
    });
  }
  const userMessageCount = messages.filter((message) => message.sourceSpeakerLabel === "user").length;
  if (userMessageCount === 0) {
    throw new AgentChatTranscriptImportRepositoryError("CHAT_TRANSCRIPT_EMPTY", `Persona Chat session '${sessionId}' has no user messages to import.`);
  }

  return {
    messages,
    userMessageCount,
    assistantMessageCount: messages.filter((message) => message.sourceSpeakerLabel === "assistant").length,
    skippedTraceMessageCount
  };
}

// Resolves the import speaker label for a chat row: only chat-channel user/assistant rows carry a
// label; every other row (trace-channel loop turns) returns undefined so the caller skips it.
function chatTranscriptSpeakerLabel(row: ChatMessageRow): "user" | "assistant" | undefined {
  if (row.channel !== "chat") {
    return undefined;
  }

  return row.sender === "user" ? "user" : row.sender === "assistant" ? "assistant" : undefined;
}

// Inserts the transcript source document row with explicit ownership policy metadata.
async function insertChatTranscriptSourceDocument(
  client: PoolClient,
  input: ImportAgentChatTranscriptInput,
  session: ChatSessionRow,
  transcript: BuiltTranscript
): Promise<SourceDocument> {
  const sourceDocumentId = input.sourceDocumentId ?? prefixedId("source");
  const retentionPolicy = input.retentionPolicy ?? "discard_after_successful_merge";
  const sourceManifest = {
    sourceFormat: "persona_chat_transcript",
    importPolicy: "user_messages_only_with_agent_context",
    sessionId: input.sessionId,
    allowedUpdateOwnerRoleId: input.allowedUpdateOwnerRoleId,
    sessionTargetRoleId: session.targetRoleId,
    userMessageCount: transcript.userMessageCount,
    assistantMessageCount: transcript.assistantMessageCount,
    skippedTraceMessageCount: transcript.skippedTraceMessageCount
  };
  const rawTextHash = `sha256:${createHash("sha256").update(JSON.stringify({ sourceManifest, messages: transcript.messages })).digest("hex")}`;
  const result = await client.query<SourceDocumentRow>(
    `INSERT INTO source_documents
       (id, workspace_id, source_kind, filename, raw_text_hash, storage_uri, retention_policy, parse_status, lifecycle_status, source_manifest)
     VALUES ($1, $2, 'agent_chat_transcript', $3, $4, $5, $6, $7, 'staged', $8::jsonb)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       source_kind AS "sourceKind",
       filename,
       raw_text_hash AS "rawTextHash",
       retention_policy AS "retentionPolicy",
       parse_status AS "parseStatus",
       lifecycle_status AS "lifecycleStatus",
       created_at AS "createdAt"`,
    [
      sourceDocumentId,
      input.workspaceId,
      `chat-${input.sessionId}.jsonl`,
      rawTextHash,
      `persona-chat://sessions/${input.sessionId}/sources/${sourceDocumentId}`,
      retentionPolicy,
      transcript.skippedTraceMessageCount > 0 ? "warning" : "parsed",
      JSON.stringify(sourceManifest)
    ]
  );

  return mapSourceDocumentRow(requiredFirstRow(result.rows, "agent chat source insert"));
}

// Inserts source speaker summaries for user and persona-agent transcript speakers.
async function insertChatTranscriptSpeakers(
  client: PoolClient,
  sourceDocument: SourceDocument,
  transcript: BuiltTranscript
): Promise<Map<"user" | "assistant", SourceSpeakerRow>> {
  // Provenance note (§5): new imports write the 'assistant' speaker label. Historic
  // source_speakers/canonical rows keep their legacy 'persona_agent' label unchanged — the label
  // is a free provenance tag (F8), and semantic weight lives in origin='synthetic', not the string.
  const speakerInputs = [
    {
      sourceSpeakerLabel: "user" as const,
      messageCount: transcript.userMessageCount,
      sampleText: transcript.messages.find((message) => message.sourceSpeakerLabel === "user")?.text
    },
    {
      sourceSpeakerLabel: "assistant" as const,
      messageCount: transcript.assistantMessageCount,
      sampleText: transcript.messages.find((message) => message.sourceSpeakerLabel === "assistant")?.text
    }
  ].filter((speaker) => speaker.messageCount > 0);
  const byLabel = new Map<"user" | "assistant", SourceSpeakerRow>();
  for (const speaker of speakerInputs) {
    const result = await client.query<SourceSpeakerRow>(
      `INSERT INTO source_speakers
         (id, workspace_id, source_document_id, source_speaker_label, sample_text, message_count)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING
         id,
         workspace_id AS "workspaceId",
         source_document_id AS "sourceDocumentId",
         source_speaker_label AS "sourceSpeakerLabel",
         sample_text AS "sampleText",
         message_count AS "messageCount",
         created_at AS "createdAt"`,
      [prefixedId("source_speaker"), sourceDocument.workspaceId, sourceDocument.id, speaker.sourceSpeakerLabel, speaker.sampleText ?? null, speaker.messageCount]
    );
    const row = requiredFirstRow(result.rows, "agent chat source speaker insert");
    byLabel.set(row.sourceSpeakerLabel, row);
  }

  return byLabel;
}

// Inserts canonical transcript messages selected for profile extraction context.
async function insertChatTranscriptCanonicalMessages(
  client: PoolClient,
  sourceDocument: SourceDocument,
  messages: ImportTranscriptMessage[]
): Promise<void> {
  for (const message of messages) {
    await client.query(
      `INSERT INTO canonical_conversation_messages
         (id, workspace_id, source_document_id, source_message_id, order_index, timestamp, source_speaker_label, text, reply_to, source_span, parser_quality, message_type, origin)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '[]'::jsonb, $9::jsonb, 'exact', 'human_message', $10)`,
      [
        prefixedId("canonical_message"),
        sourceDocument.workspaceId,
        sourceDocument.id,
        message.sourceMessageId,
        message.orderIndex,
        message.timestamp,
        message.sourceSpeakerLabel,
        message.text,
        JSON.stringify(message.sourceSpan),
        // ADR-003 A2: assistant (persona) speech is model-synthesized — marked at the source so the
        // extraction chain can exclude it from evidence for every profile domain.
        message.sourceSpeakerLabel === "assistant" ? "synthetic" : "human"
      ]
    );
  }
}

// Inserts import quality metadata for the generated transcript source.
async function insertChatTranscriptImportQuality(
  client: PoolClient,
  sourceDocument: SourceDocument,
  transcript: BuiltTranscript
): Promise<void> {
  const warnings =
    transcript.skippedTraceMessageCount === 0
      ? []
      : [`Skipped ${transcript.skippedTraceMessageCount} trace-channel chat messages as trace-only rows.`];
  const report: ImportQualityPayload = {
    format: "canonical_jsonl",
    status: warnings.length === 0 ? "parsed" : "warning",
    messageCount: transcript.messages.length,
    speakerCount: transcript.assistantMessageCount > 0 ? 2 : 1,
    warnings
  };
  const result = await client.query(
    `INSERT INTO import_quality_reports (id, workspace_id, source_document_id, report)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       source_document_id AS "sourceDocumentId",
       report,
       created_at AS "createdAt"`,
    [prefixedId("import_quality"), sourceDocument.workspaceId, sourceDocument.id, JSON.stringify(report)]
  );
  importQualityReportSchema.parse({
    ...requiredFirstRow(result.rows, "agent chat import quality insert"),
    createdAt: requiredFirstRow(result.rows, "agent chat import quality insert").createdAt.toISOString()
  });
}

// Inserts confirmed bindings that encode user-owned target and persona-agent context policy.
async function insertChatTranscriptBindings(
  client: PoolClient,
  sourceDocument: SourceDocument,
  speakers: Map<"user" | "assistant", SourceSpeakerRow>,
  allowedOwnerRoleId: string,
  sessionTargetRoleId: string
): Promise<SpeakerRoleBinding[]> {
  const userSpeaker = speakers.get("user");
  if (userSpeaker === undefined) {
    throw new AgentChatTranscriptImportRepositoryError("CHAT_TRANSCRIPT_EMPTY", "Agent chat transcript import requires a user speaker.");
  }
  const bindings = [await insertConfirmedBinding(client, sourceDocument, userSpeaker.id, allowedOwnerRoleId, "bind_existing_target")];
  const assistantSpeaker = speakers.get("assistant");
  if (assistantSpeaker !== undefined) {
    bindings.push(await insertConfirmedBinding(client, sourceDocument, assistantSpeaker.id, sessionTargetRoleId, "bind_existing_context"));
  }

  return bindings;
}

// Inserts one confirmed source-speaker binding row.
async function insertConfirmedBinding(
  client: PoolClient,
  sourceDocument: SourceDocument,
  sourceSpeakerId: string,
  workspaceRoleId: string,
  action: "bind_existing_target" | "bind_existing_context"
): Promise<SpeakerRoleBinding> {
  const result = await client.query<SpeakerBindingRow>(
    `INSERT INTO speaker_role_bindings
       (id, workspace_id, source_document_id, source_speaker_id, workspace_role_id, action, status, confirmed_by_user)
     VALUES ($1, $2, $3, $4, $5, $6, 'confirmed', true)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       source_document_id AS "sourceDocumentId",
       source_speaker_id AS "sourceSpeakerId",
       workspace_role_id AS "workspaceRoleId",
       action,
       status,
       confirmed_by_user AS "confirmedByUser",
       updated_at AS "updatedAt"`,
    [prefixedId("speaker_binding"), sourceDocument.workspaceId, sourceDocument.id, sourceSpeakerId, workspaceRoleId, action]
  );

  return mapSpeakerBindingRow(requiredFirstRow(result.rows, "agent chat speaker binding insert"));
}

// Inserts queued Profile Build run state for the allowed owner role only.
async function insertQueuedProfileBuild(
  client: PoolClient,
  input: ImportAgentChatTranscriptInput,
  sourceDocumentId: string,
  sessionTargetRoleId: string
): Promise<AgentChatTranscriptImportResult["profileBuild"]> {
  const run = await insertProfileBuildRun(client, input, sourceDocumentId, sessionTargetRoleId);
  const steps = await insertInitialProfileBuildSteps(client, run);
  const outbox = await insertProfileBuildOutbox(client, run);

  return { run, steps, outbox };
}

// Inserts the queued profile build run with no simulated target in targetRoleIds.
async function insertProfileBuildRun(
  client: PoolClient,
  input: ImportAgentChatTranscriptInput,
  sourceDocumentId: string,
  sessionTargetRoleId: string
): Promise<ProfileBuildRun> {
  const runId = prefixedId("profile_build_run");
  try {
    const result = await client.query<ProfileBuildRunRow>(
      `INSERT INTO profile_build_runs
         (id, workspace_id, source_document_ids, target_role_ids, context_role_ids, other_role_ids, status, policy_version, prompt_version, model_ref)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, '[]'::jsonb, 'queued', $6, $7, $8)
       RETURNING
         id,
         workspace_id AS "workspaceId",
         source_document_ids AS "sourceDocumentIds",
         target_role_ids AS "targetRoleIds",
         context_role_ids AS "contextRoleIds",
         other_role_ids AS "otherRoleIds",
         status,
         policy_version AS "policyVersion",
         prompt_version AS "promptVersion",
         model_ref AS "modelRef",
         result_summary AS "resultSummary",
         warnings,
         created_at AS "createdAt",
         updated_at AS "updatedAt"`,
      [
        runId,
        input.workspaceId,
        JSON.stringify([sourceDocumentId]),
        JSON.stringify([input.allowedUpdateOwnerRoleId]),
        JSON.stringify([sessionTargetRoleId]),
        input.policyVersion,
        input.promptVersion,
        input.modelRef ?? null
      ]
    );

    return mapProfileBuildRunRow(requiredFirstRow(result.rows, "agent chat profile build run insert"));
  } catch (error) {
    // A concurrent transcript import racing an existing in-flight run trips the workspace single-flight
    // partial unique index; convert that 23505 into the shared typed code instead of a raw pg error.
    throw mapAgentChatProfileBuildSingleFlightViolation(error);
  }
}

// Maps the workspace single-flight partial-unique-index violation (23505 on
// profile_build_runs_workspace_single_flight_idx) to the typed PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT error,
// matching the code ProfileBuildRepository emits so both the pre-check and the lost insert race converge on
// the same typed envelope. The constraint is matched by substring; non-matching errors pass through.
function mapAgentChatProfileBuildSingleFlightViolation(error: unknown): unknown {
  if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505") {
    const constraint = (error as { constraint?: unknown }).constraint;
    if (typeof constraint === "string" && constraint.startsWith("profile_build_runs") && constraint.includes("single_flight")) {
      return new AgentChatTranscriptImportRepositoryError(
        "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT",
        "A profile build run is already queued or running for this workspace."
      );
    }
  }
  return error;
}

// Inserts the standard skeleton steps for a queued profile build run.
async function insertInitialProfileBuildSteps(client: PoolClient, run: ProfileBuildRun): Promise<ProfileBuildStep[]> {
  const steps: Array<{ stepName: string; status: ProfileBuildStep["status"]; outputSummary: Record<string, unknown> }> = [
    { stepName: "prepare_build", status: "succeeded", outputSummary: { prepared: true, sourceKind: "agent_chat_transcript" } },
    { stepName: "extract_profile_patch", status: "queued", outputSummary: {} },
    { stepName: "verify_candidate_signals", status: "queued", outputSummary: {} },
    { stepName: "merge_profile_patch", status: "queued", outputSummary: {} },
    { stepName: "save_persona_version", status: "queued", outputSummary: {} },
    { stepName: "retention_cleanup", status: "queued", outputSummary: {} },
    { stepName: "write_trace", status: "queued", outputSummary: {} }
  ];
  const inserted: ProfileBuildStep[] = [];
  for (const step of steps) {
    const result = await client.query<ProfileBuildStepRow>(
      `INSERT INTO profile_build_steps
         (id, workspace_id, profile_build_run_id, step_name, status, input_ref, output_summary, started_at, finished_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
       RETURNING
         id,
         workspace_id AS "workspaceId",
         profile_build_run_id AS "profileBuildRunId",
         step_name AS "stepName",
         status,
         input_ref AS "inputRef",
         output_summary AS "outputSummary",
         error_summary AS "errorSummary",
         started_at AS "startedAt",
         finished_at AS "finishedAt",
         created_at AS "createdAt"`,
      [
        deterministicStepId(run.id, step.stepName),
        run.workspaceId,
        run.id,
        step.stepName,
        step.status,
        JSON.stringify({
          sourceDocumentIds: run.sourceDocumentIds,
          targetRoleIds: run.targetRoleIds,
          contextRoleIds: run.contextRoleIds,
          otherRoleIds: run.otherRoleIds
        }),
        JSON.stringify(step.outputSummary),
        step.status === "succeeded" ? new Date() : null,
        step.status === "succeeded" ? new Date() : null
      ]
    );
    inserted.push(mapProfileBuildStepRow(requiredFirstRow(result.rows, "agent chat profile build step insert")));
  }

  return inserted;
}

// Inserts the durable queue outbox intent for the downstream profile-build worker.
async function insertProfileBuildOutbox(client: PoolClient, run: ProfileBuildRun): Promise<ProfileBuildOutboxSummary> {
  const task = startProfileBuildTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: run.workspaceId,
      profileBuildRunId: run.id
    }
  });
  const result = await client.query<ProfileBuildOutboxRow>(
    `INSERT INTO queue_outbox (id, workspace_id, queue_name, job_name, job_id, payload, status)
     VALUES ($1, $2, 'profile-build', 'start_profile_build', $3, $4::jsonb, 'pending')
     RETURNING id, queue_name AS "queueName", job_name AS "jobName", job_id AS "jobId"`,
    [prefixedId("outbox"), run.workspaceId, deterministicProfileBuildJobId(run.id), JSON.stringify(task.payload)]
  );

  return profileBuildOutboxSummarySchema.parse(requiredFirstRow(result.rows, "agent chat profile build outbox insert"));
}

// Builds the deterministic BullMQ profile-build job id.
function deterministicProfileBuildJobId(profileBuildRunId: string): string {
  const digest = createHash("sha256").update(`profile-build:${profileBuildRunId}`).digest("hex").slice(0, 32);
  return `pm_profile_build_${digest}`;
}

// Builds a deterministic profile-build step id.
function deterministicStepId(profileBuildRunId: string, stepName: string): string {
  return `profile_step_${createHash("sha256").update(`${profileBuildRunId}:${stepName}`).digest("hex").slice(0, 32)}`;
}

// Generates repository-owned ids with stable semantic prefixes.
function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// Returns the first row or fails loudly for impossible empty RETURNING results.
function requiredFirstRow<Row>(rows: Row[], context: string): Row {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`Expected ${context} to return a row.`);
  }

  return row;
}

// Maps a PostgreSQL source document row into the public DTO.
function mapSourceDocumentRow(row: SourceDocumentRow): SourceDocument {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceKind: row.sourceKind,
    rawTextHash: row.rawTextHash,
    retentionPolicy: row.retentionPolicy,
    parseStatus: row.parseStatus,
    lifecycleStatus: row.lifecycleStatus,
    createdAt: row.createdAt.toISOString()
  };

  return sourceDocumentSchema.parse(row.filename === null ? dto : { ...dto, filename: row.filename });
}

// Maps a PostgreSQL binding row into the public DTO.
function mapSpeakerBindingRow(row: SpeakerBindingRow): SpeakerRoleBinding {
  return speakerRoleBindingSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentId: row.sourceDocumentId,
    sourceSpeakerId: row.sourceSpeakerId,
    workspaceRoleId: row.workspaceRoleId,
    action: row.action,
    status: row.status,
    confirmedByUser: row.confirmedByUser,
    updatedAt: row.updatedAt.toISOString()
  });
}

// Maps a PostgreSQL profile build run row into the public DTO.
function mapProfileBuildRunRow(row: ProfileBuildRunRow): ProfileBuildRun {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentIds: parseStringArray(row.sourceDocumentIds),
    targetRoleIds: parseStringArray(row.targetRoleIds),
    contextRoleIds: parseStringArray(row.contextRoleIds),
    otherRoleIds: parseStringArray(row.otherRoleIds),
    status: row.status,
    policyVersion: row.policyVersion,
    promptVersion: row.promptVersion,
    resultSummary: parseRecord(row.resultSummary),
    warnings: parseStringArray(row.warnings),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };

  return profileBuildRunSchema.parse(row.modelRef === null ? dto : { ...dto, modelRef: row.modelRef });
}

// Maps a PostgreSQL profile build step row into the public DTO.
function mapProfileBuildStepRow(row: ProfileBuildStepRow): ProfileBuildStep {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    profileBuildRunId: row.profileBuildRunId,
    stepName: row.stepName,
    status: row.status,
    inputRef: parseRecord(row.inputRef),
    outputSummary: parseRecord(row.outputSummary),
    createdAt: row.createdAt.toISOString()
  };

  return profileBuildStepSchema.parse({
    ...dto,
    ...(row.errorSummary === null ? {} : { errorSummary: parseRecord(row.errorSummary) }),
    ...(row.startedAt === null ? {} : { startedAt: row.startedAt.toISOString() }),
    ...(row.finishedAt === null ? {} : { finishedAt: row.finishedAt.toISOString() })
  });
}

// Parses JSONB arrays from pg into string arrays.
function parseStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
}

// Parses JSONB objects from pg into plain records.
function parseRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}
