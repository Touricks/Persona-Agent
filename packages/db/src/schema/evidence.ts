import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

export const evidenceWindowTable = pgTable("evidence_windows", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  sourceDocumentId: text("source_document_id").notNull(),
  policyVersion: text("policy_version").notNull(),
  messageIds: jsonb("message_ids").notNull(),
  participantPersonIds: jsonb("participant_person_ids").notNull(),
  unresolvedSpeakerLabels: jsonb("unresolved_speaker_labels").notNull(),
  startTimestamp: timestamp("start_timestamp", { withTimezone: true }).notNull(),
  endTimestamp: timestamp("end_timestamp", { withTimezone: true }).notNull(),
  buildReason: text("build_reason").notNull(),
  overlapGroupId: text("overlap_group_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const providerTraceTable = pgTable("provider_traces", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  requestId: text("request_id").notNull(),
  providerResponseId: text("provider_response_id"),
  domain: text("domain").notNull(),
  schemaVersion: text("schema_version").notNull(),
  policyVersion: text("policy_version"),
  evidenceWindowId: text("evidence_window_id").notNull(),
  requestBody: jsonb("request_body").notNull(),
  rawOutput: jsonb("raw_output"),
  validationStatus: text("validation_status").notNull(),
  traceStatus: text("trace_status").notNull().default("parsed"),
  parseStatus: text("parse_status").notNull().default("schema_valid"),
  rawOutputAuditStatus: text("raw_output_audit_status").notNull().default("raw_stored"),
  redactedError: jsonb("redacted_error"),
  retryCount: integer("retry_count").notNull().default(0),
  tokenCost: integer("token_cost"),
  latencyMs: integer("latency_ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const evidenceRefTable = pgTable("evidence_refs", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  sourceDocumentId: text("source_document_id").notNull(),
  evidenceWindowId: text("evidence_window_id"),
  canonicalMessageId: text("canonical_message_id").notNull(),
  sourceMessageId: text("source_message_id").notNull(),
  speakerPersonId: text("speaker_person_id"),
  timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
  quote: text("quote").notNull(),
  sourceSpan: jsonb("source_span").notNull(),
  quoteMatchStatus: text("quote_match_status").notNull(),
  dedupeKey: text("dedupe_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const observationRecordTable = pgTable("observation_records", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  personId: text("person_id").notNull(),
  sourceDocumentId: text("source_document_id").notNull(),
  evidenceWindowId: text("evidence_window_id").notNull(),
  domain: text("domain").notNull(),
  patternKey: jsonb("pattern_key").notNull(),
  claim: text("claim").notNull(),
  evidenceRefIds: jsonb("evidence_ref_ids").notNull(),
  counterEvidenceRefIds: jsonb("counter_evidence_ref_ids").notNull(),
  scope: jsonb("scope"),
  firstObservedAt: timestamp("first_observed_at", { withTimezone: true }).notNull(),
  lastObservedAt: timestamp("last_observed_at", { withTimezone: true }).notNull(),
  validationStatus: text("validation_status").notNull(),
  rejectionReason: text("rejection_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const personEvidenceIndexTable = pgTable("person_evidence_index", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  personId: text("person_id").notNull(),
  evidenceRefId: text("evidence_ref_id").notNull(),
  observationRecordId: text("observation_record_id"),
  evidenceWindowId: text("evidence_window_id").notNull(),
  domain: text("domain"),
  patternKey: jsonb("pattern_key"),
  scope: jsonb("scope"),
  evidenceRole: text("evidence_role").notNull(),
  dedupeKey: text("dedupe_key").notNull(),
  bindingStatus: text("binding_status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export type EvidenceWindowRow = InferSelectModel<typeof evidenceWindowTable>;
export type NewEvidenceWindowRow = InferInsertModel<typeof evidenceWindowTable>;
export type ProviderTraceRow = InferSelectModel<typeof providerTraceTable>;
export type NewProviderTraceRow = InferInsertModel<typeof providerTraceTable>;
export type EvidenceRefRow = InferSelectModel<typeof evidenceRefTable>;
export type NewEvidenceRefRow = InferInsertModel<typeof evidenceRefTable>;
export type ObservationRecordRow = InferSelectModel<typeof observationRecordTable>;
export type NewObservationRecordRow = InferInsertModel<typeof observationRecordTable>;
export type PersonEvidenceIndexRow = InferSelectModel<typeof personEvidenceIndexTable>;
export type NewPersonEvidenceIndexRow = InferInsertModel<typeof personEvidenceIndexTable>;
