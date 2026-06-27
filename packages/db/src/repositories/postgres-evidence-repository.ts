import type { QueryResultRow } from "pg";

import type { DatabaseRuntime } from "../client.js";
import type {
  EvidenceRefRow,
  EvidenceWindowRow,
  ObservationRecordRow,
  PersonEvidenceIndexRow,
  ProviderTraceRow
} from "../schema/evidence.js";
import type { EvidenceRepository, ProviderTraceListFilter } from "./evidence-repository.js";

export function createPostgresEvidenceRepository(database: DatabaseRuntime): EvidenceRepository {
  return {
    async saveEvidenceWindows(input) {
      const rows: EvidenceWindowRow[] = [];
      for (const window of input) {
        const result = await database.pool.query<EvidenceWindowQueryRow>(
          `
            insert into evidence_windows (
              id, workspace_id, source_document_id, policy_version, message_ids, participant_person_ids,
              unresolved_speaker_labels, start_timestamp, end_timestamp, build_reason, overlap_group_id, created_at
            )
            values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            on conflict (id) do update set
              policy_version = excluded.policy_version,
              message_ids = excluded.message_ids,
              participant_person_ids = excluded.participant_person_ids,
              unresolved_speaker_labels = excluded.unresolved_speaker_labels
            returning *
          `,
          [
            window.id,
            window.workspaceId,
            window.sourceDocumentId,
            window.policyVersion,
            JSON.stringify(window.messageIds),
            JSON.stringify(window.participantPersonIds),
            JSON.stringify(window.unresolvedSpeakerLabels),
            window.startTimestamp,
            window.endTimestamp,
            window.buildReason,
            window.overlapGroupId ?? null,
            window.createdAt
          ]
        );
        rows.push(mapEvidenceWindowRow(requireRow(result.rows[0], window.id)));
      }
      return rows;
    },

    async getEvidenceWindowsByIds(workspaceId, windowIds) {
      if (windowIds.length === 0) {
        return [];
      }
      const result = await database.pool.query<EvidenceWindowQueryRow>(
        `
          select *
          from evidence_windows
          where workspace_id = $1 and id = any($2::text[])
          order by created_at asc
        `,
        [workspaceId, windowIds]
      );
      return result.rows.map(mapEvidenceWindowRow);
    },

    async saveProviderTrace(input) {
      const result = await database.pool.query<ProviderTraceQueryRow>(
        `
          insert into provider_traces (
            id, workspace_id, provider, model, request_id, provider_response_id, domain, schema_version,
            policy_version, evidence_window_id, request_body, raw_output, validation_status, trace_status,
            parse_status, raw_output_audit_status, redacted_error, retry_count, token_cost, latency_ms, created_at
          )
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
          on conflict (id) do update set
            provider_response_id = excluded.provider_response_id,
            request_body = excluded.request_body,
            raw_output = excluded.raw_output,
            validation_status = excluded.validation_status,
            trace_status = excluded.trace_status,
            parse_status = excluded.parse_status,
            raw_output_audit_status = excluded.raw_output_audit_status,
            redacted_error = excluded.redacted_error,
            retry_count = excluded.retry_count,
            token_cost = excluded.token_cost,
            latency_ms = excluded.latency_ms
          returning *
        `,
        [
          input.id,
          input.workspaceId,
          input.provider,
          input.model,
          input.requestId,
          input.providerResponseId ?? null,
          input.domain,
          input.schemaVersion,
          input.policyVersion ?? null,
          input.evidenceWindowId,
          JSON.stringify(input.requestBody),
          JSON.stringify(input.rawOutput ?? null),
          input.validationStatus,
          input.traceStatus,
          input.parseStatus,
          input.rawOutputAuditStatus,
          input.redactedError ? JSON.stringify(input.redactedError) : null,
          input.retryCount,
          input.tokenCost ?? null,
          input.latencyMs ?? null,
          input.createdAt
        ]
      );
      return mapProviderTraceRow(requireRow(result.rows[0], input.id));
    },

    async getProviderTrace(workspaceId, providerTraceId) {
      const result = await database.pool.query<ProviderTraceQueryRow>(
        "select * from provider_traces where workspace_id = $1 and id = $2",
        [workspaceId, providerTraceId]
      );
      return result.rows[0] ? mapProviderTraceRow(result.rows[0]) : null;
    },

    async listProviderTraceSummaries(filter: ProviderTraceListFilter) {
      const result = await database.pool.query<ProviderTraceQueryRow>(
        `
          select *
          from provider_traces
          where workspace_id = $1
          order by created_at desc, id asc
          limit $2
        `,
        [filter.workspaceId, filter.limit ?? 50]
      );
      return result.rows.map(mapProviderTraceRow);
    },

    async saveEvidenceRefs(input) {
      const rows: EvidenceRefRow[] = [];
      for (const ref of input) {
        const result = await database.pool.query<EvidenceRefQueryRow>(
          `
            insert into evidence_refs (
              id, workspace_id, source_document_id, evidence_window_id, canonical_message_id,
              source_message_id, speaker_person_id, timestamp, quote, source_span, quote_match_status,
              dedupe_key, created_at
            )
            values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            on conflict (id) do nothing
            returning *
          `,
          [
            ref.id,
            ref.workspaceId,
            ref.sourceDocumentId,
            ref.evidenceWindowId ?? null,
            ref.canonicalMessageId,
            ref.sourceMessageId,
            ref.speakerPersonId ?? null,
            ref.timestamp,
            ref.quote,
            JSON.stringify(ref.sourceSpan),
            ref.quoteMatchStatus,
            ref.dedupeKey,
            ref.createdAt
          ]
        );
        if (result.rows[0]) {
          rows.push(mapEvidenceRefRow(result.rows[0]));
        }
      }
      return rows;
    },

    async saveObservationRecord(input) {
      const result = await database.pool.query<ObservationRecordQueryRow>(
        `
          insert into observation_records (
            id, workspace_id, person_id, source_document_id, evidence_window_id, domain, pattern_key,
            claim, evidence_ref_ids, counter_evidence_ref_ids, scope, first_observed_at,
            last_observed_at, validation_status, rejection_reason, created_at
          )
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
          on conflict (id) do update set validation_status = excluded.validation_status
          returning *
        `,
        [
          input.id,
          input.workspaceId,
          input.personId,
          input.sourceDocumentId,
          input.evidenceWindowId,
          input.domain,
          JSON.stringify(input.patternKey),
          input.claim,
          JSON.stringify(input.evidenceRefIds),
          JSON.stringify(input.counterEvidenceRefIds),
          input.scope ? JSON.stringify(input.scope) : null,
          input.firstObservedAt,
          input.lastObservedAt,
          input.validationStatus,
          input.rejectionReason ?? null,
          input.createdAt
        ]
      );
      return mapObservationRecordRow(requireRow(result.rows[0], input.id));
    },

    async savePersonEvidenceIndex(input) {
      const rows: PersonEvidenceIndexRow[] = [];
      for (const index of input) {
        const result = await database.pool.query<PersonEvidenceIndexQueryRow>(
          `
            insert into person_evidence_index (
              id, workspace_id, person_id, evidence_ref_id, observation_record_id, evidence_window_id,
              domain, pattern_key, scope, evidence_role, dedupe_key, binding_status, created_at
            )
            values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            on conflict (id) do nothing
            returning *
          `,
          [
            index.id,
            index.workspaceId,
            index.personId,
            index.evidenceRefId,
            index.observationRecordId ?? null,
            index.evidenceWindowId,
            index.domain ?? null,
            index.patternKey ? JSON.stringify(index.patternKey) : null,
            index.scope ? JSON.stringify(index.scope) : null,
            index.evidenceRole,
            index.dedupeKey,
            index.bindingStatus,
            index.createdAt
          ]
        );
        if (result.rows[0]) {
          rows.push(mapPersonEvidenceIndexRow(result.rows[0]));
        }
      }
      return rows;
    },

    async listObservationRecords(workspaceId, personId) {
      const result = await database.pool.query<ObservationRecordQueryRow>(
        "select * from observation_records where workspace_id = $1 and person_id = $2 order by created_at asc",
        [workspaceId, personId]
      );
      return result.rows.map(mapObservationRecordRow);
    }
  };
}

function requireRow<Row>(row: Row | undefined, id: string): Row {
  if (!row) {
    throw new Error(`Evidence row ${id} was not persisted.`);
  }
  return row;
}

interface EvidenceWindowQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  source_document_id: string;
  policy_version: string;
  message_ids: string[];
  participant_person_ids: string[];
  unresolved_speaker_labels: string[];
  start_timestamp: Date;
  end_timestamp: Date;
  build_reason: string;
  overlap_group_id: string | null;
  created_at: Date;
}

interface ProviderTraceQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  provider: string;
  model: string;
  request_id: string;
  provider_response_id: string | null;
  domain: string;
  schema_version: string;
  policy_version: string | null;
  evidence_window_id: string;
  request_body: unknown;
  raw_output: unknown;
  validation_status: string;
  trace_status: string;
  parse_status: string;
  raw_output_audit_status: string;
  redacted_error: unknown;
  retry_count: number;
  token_cost: number | null;
  latency_ms: number | null;
  created_at: Date;
}

interface EvidenceRefQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  source_document_id: string;
  evidence_window_id: string | null;
  canonical_message_id: string;
  source_message_id: string;
  speaker_person_id: string | null;
  timestamp: Date;
  quote: string;
  source_span: unknown;
  quote_match_status: string;
  dedupe_key: string;
  created_at: Date;
}

interface ObservationRecordQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  person_id: string;
  source_document_id: string;
  evidence_window_id: string;
  domain: string;
  pattern_key: unknown;
  claim: string;
  evidence_ref_ids: string[];
  counter_evidence_ref_ids: string[];
  scope: unknown;
  first_observed_at: Date;
  last_observed_at: Date;
  validation_status: string;
  rejection_reason: string | null;
  created_at: Date;
}

interface PersonEvidenceIndexQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  person_id: string;
  evidence_ref_id: string;
  observation_record_id: string | null;
  evidence_window_id: string;
  domain: string | null;
  pattern_key: unknown;
  scope: unknown;
  evidence_role: string;
  dedupe_key: string;
  binding_status: string;
  created_at: Date;
}

function mapEvidenceWindowRow(row: EvidenceWindowQueryRow): EvidenceWindowRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceDocumentId: row.source_document_id,
    policyVersion: row.policy_version,
    messageIds: row.message_ids,
    participantPersonIds: row.participant_person_ids,
    unresolvedSpeakerLabels: row.unresolved_speaker_labels,
    startTimestamp: row.start_timestamp,
    endTimestamp: row.end_timestamp,
    buildReason: row.build_reason,
    overlapGroupId: row.overlap_group_id,
    createdAt: row.created_at
  };
}

function mapProviderTraceRow(row: ProviderTraceQueryRow): ProviderTraceRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    provider: row.provider,
    model: row.model,
    requestId: row.request_id,
    providerResponseId: row.provider_response_id,
    domain: row.domain,
    schemaVersion: row.schema_version,
    policyVersion: row.policy_version,
    evidenceWindowId: row.evidence_window_id,
    requestBody: row.request_body,
    rawOutput: row.raw_output,
    validationStatus: row.validation_status,
    traceStatus: row.trace_status,
    parseStatus: row.parse_status,
    rawOutputAuditStatus: row.raw_output_audit_status,
    redactedError: row.redacted_error,
    retryCount: row.retry_count,
    tokenCost: row.token_cost,
    latencyMs: row.latency_ms,
    createdAt: row.created_at
  };
}

function mapEvidenceRefRow(row: EvidenceRefQueryRow): EvidenceRefRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceDocumentId: row.source_document_id,
    evidenceWindowId: row.evidence_window_id,
    canonicalMessageId: row.canonical_message_id,
    sourceMessageId: row.source_message_id,
    speakerPersonId: row.speaker_person_id,
    timestamp: row.timestamp,
    quote: row.quote,
    sourceSpan: row.source_span,
    quoteMatchStatus: row.quote_match_status,
    dedupeKey: row.dedupe_key,
    createdAt: row.created_at
  };
}

function mapObservationRecordRow(row: ObservationRecordQueryRow): ObservationRecordRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    personId: row.person_id,
    sourceDocumentId: row.source_document_id,
    evidenceWindowId: row.evidence_window_id,
    domain: row.domain,
    patternKey: row.pattern_key,
    claim: row.claim,
    evidenceRefIds: row.evidence_ref_ids,
    counterEvidenceRefIds: row.counter_evidence_ref_ids,
    scope: row.scope,
    firstObservedAt: row.first_observed_at,
    lastObservedAt: row.last_observed_at,
    validationStatus: row.validation_status,
    rejectionReason: row.rejection_reason,
    createdAt: row.created_at
  };
}

function mapPersonEvidenceIndexRow(row: PersonEvidenceIndexQueryRow): PersonEvidenceIndexRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    personId: row.person_id,
    evidenceRefId: row.evidence_ref_id,
    observationRecordId: row.observation_record_id,
    evidenceWindowId: row.evidence_window_id,
    domain: row.domain,
    patternKey: row.pattern_key,
    scope: row.scope,
    evidenceRole: row.evidence_role,
    dedupeKey: row.dedupe_key,
    bindingStatus: row.binding_status,
    createdAt: row.created_at
  };
}
