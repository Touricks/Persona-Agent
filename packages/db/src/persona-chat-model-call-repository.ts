// Postgres repository for 087-A Persona Chat provider model-call reference rows.
// The worker hook writes one row per provider call (idempotent by id); the Trace Console API reads them
// back (list by scope + fetch one by id) alongside the ArtifactStore blob. This repository is deliberately
// separate from the SELECT-only trace-console-repository so its single write path (insertModelCallRef)
// stays out of the read-model audit surface. Thresholds/config are never read here — the caller injects.
import type { Pool } from "pg";
import type {
  PersonaChatModelCallKind,
  PersonaChatModelCallRef,
  PersonaChatModelCallStatus
} from "@persona-memory/contracts";

export interface InsertModelCallRefInput {
  id: string;
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
  callSeq: number;
  callKind: PersonaChatModelCallKind;
  modelRef: string;
  status: PersonaChatModelCallStatus;
  httpStatus?: number;
  latencyMs: number;
  tokenUsage?: Record<string, unknown>;
  promptTemplateId?: string;
  policyVersion?: string;
  reasoningEffort?: string;
  thinkingType?: string;
  artifactUri?: string;
  payloadSha256?: string;
  payloadBytes?: number;
  truncated: boolean;
  errorMessage?: string;
}

export interface ListModelCallRefsInput {
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
}

export interface GetModelCallRefInput {
  workspaceId: string;
  id: string;
}

interface ModelCallRefRow {
  id: string;
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
  callSeq: number;
  callKind: string;
  modelRef: string;
  status: string;
  httpStatus: number | null;
  latencyMs: number;
  tokenUsage: Record<string, unknown> | null;
  promptTemplateId: string | null;
  policyVersion: string | null;
  reasoningEffort: string | null;
  thinkingType: string | null;
  artifactUri: string | null;
  payloadSha256: string | null;
  payloadBytes: number | null;
  truncated: boolean;
  errorMessage: string | null;
  createdAt: Date;
}

const selectColumns = `
  id,
  workspace_id AS "workspaceId",
  session_id AS "sessionId",
  user_message_id AS "userMessageId",
  call_seq AS "callSeq",
  call_kind AS "callKind",
  model_ref AS "modelRef",
  status,
  http_status AS "httpStatus",
  latency_ms AS "latencyMs",
  token_usage AS "tokenUsage",
  prompt_template_id AS "promptTemplateId",
  policy_version AS "policyVersion",
  reasoning_effort AS "reasoningEffort",
  thinking_type AS "thinkingType",
  artifact_uri AS "artifactUri",
  payload_sha256 AS "payloadSha256",
  payload_bytes AS "payloadBytes",
  truncated,
  error_message AS "errorMessage",
  created_at AS "createdAt"
`;

export class PersonaChatModelCallRepository {
  private readonly pool: Pool;

  // Creates a Persona Chat model-call reference repository over a Postgres pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Inserts one model-call reference row, idempotent by id (a retried hook never duplicates a row).
  async insertModelCallRef(input: InsertModelCallRefInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO persona_chat_model_call_refs (
         id, workspace_id, session_id, user_message_id, call_seq, call_kind, model_ref, status,
         http_status, latency_ms, token_usage, prompt_template_id, policy_version, reasoning_effort,
         thinking_type, artifact_uri, payload_sha256, payload_bytes, truncated, error_message
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       ON CONFLICT (id) DO NOTHING`,
      [
        input.id,
        input.workspaceId,
        input.sessionId,
        input.userMessageId,
        input.callSeq,
        input.callKind,
        input.modelRef,
        input.status,
        input.httpStatus ?? null,
        input.latencyMs,
        input.tokenUsage === undefined ? null : JSON.stringify(input.tokenUsage),
        input.promptTemplateId ?? null,
        input.policyVersion ?? null,
        input.reasoningEffort ?? null,
        input.thinkingType ?? null,
        input.artifactUri ?? null,
        input.payloadSha256 ?? null,
        input.payloadBytes ?? null,
        input.truncated,
        input.errorMessage ?? null
      ]
    );
  }

  // Lists model-call references for a user message in call_seq order (loop rounds then final reply).
  async listModelCallRefs(input: ListModelCallRefsInput): Promise<PersonaChatModelCallRef[]> {
    const result = await this.pool.query<ModelCallRefRow>(
      `SELECT ${selectColumns}
         FROM persona_chat_model_call_refs
        WHERE workspace_id = $1 AND session_id = $2 AND user_message_id = $3
        ORDER BY call_seq ASC`,
      [input.workspaceId, input.sessionId, input.userMessageId]
    );

    return result.rows.map(mapModelCallRefRow);
  }

  // Reads one model-call reference by id within a workspace scope (cross-workspace ids resolve to undefined).
  async getModelCallRef(input: GetModelCallRefInput): Promise<PersonaChatModelCallRef | undefined> {
    const result = await this.pool.query<ModelCallRefRow>(
      `SELECT ${selectColumns}
         FROM persona_chat_model_call_refs
        WHERE id = $1 AND workspace_id = $2`,
      [input.id, input.workspaceId]
    );

    const row = result.rows[0];
    return row === undefined ? undefined : mapModelCallRefRow(row);
  }
}

// Maps a raw row into the contract DTO, omitting null optional metadata so strict schemas parse cleanly.
function mapModelCallRefRow(row: ModelCallRefRow): PersonaChatModelCallRef {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    sessionId: row.sessionId,
    userMessageId: row.userMessageId,
    callSeq: row.callSeq,
    callKind: row.callKind as PersonaChatModelCallKind,
    modelRef: row.modelRef,
    status: row.status as PersonaChatModelCallStatus,
    ...(row.httpStatus === null ? {} : { httpStatus: row.httpStatus }),
    latencyMs: row.latencyMs,
    ...(row.tokenUsage === null ? {} : { tokenUsage: row.tokenUsage }),
    ...(row.promptTemplateId === null ? {} : { promptTemplateId: row.promptTemplateId }),
    ...(row.policyVersion === null ? {} : { policyVersion: row.policyVersion }),
    ...(row.reasoningEffort === null ? {} : { reasoningEffort: row.reasoningEffort }),
    ...(row.thinkingType === null ? {} : { thinkingType: row.thinkingType }),
    ...(row.artifactUri === null ? {} : { artifactUri: row.artifactUri }),
    ...(row.payloadSha256 === null ? {} : { payloadSha256: row.payloadSha256 }),
    ...(row.payloadBytes === null ? {} : { payloadBytes: row.payloadBytes }),
    truncated: row.truncated,
    ...(row.errorMessage === null ? {} : { errorMessage: row.errorMessage }),
    createdAt: row.createdAt.toISOString()
  };
}
