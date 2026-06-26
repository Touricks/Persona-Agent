import { jsonb, pgTable, text, timestamp, real } from "drizzle-orm/pg-core";

export const memoryDocuments = pgTable("memory_documents", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  currentVersionId: text("current_version_id"),
  status: text("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const memoryDocumentVersions = pgTable("memory_document_versions", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  memoryDocumentId: text("memory_document_id").notNull(),
  renderedMarkdown: text("rendered_markdown").notNull(),
  entryIds: jsonb("entry_ids").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const memoryEntries = pgTable("memory_entries", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  kind: text("kind").notNull(),
  status: text("status").notNull(),
  content: text("content").notNull(),
  sourceRefs: jsonb("source_refs").notNull(),
  confidence: real("confidence").notNull(),
  embeddingText: text("embedding_text").notNull(),
  graphHints: jsonb("graph_hints").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const personalityExtractionRuns = pgTable("personality_extraction_runs", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  dimensionSet: text("dimension_set").notNull(),
  orientationSnapshot: jsonb("orientation_snapshot").notNull(),
  signalIds: jsonb("signal_ids").$type<string[]>().notNull(),
  providerTraceRef: text("provider_trace_ref"),
  status: text("status").notNull(),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const personalitySignals = pgTable("personality_signals", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  runId: text("run_id").notNull(),
  dimension: text("dimension").notNull(),
  observedDirection: text("observed_direction").notNull(),
  subjectRole: text("subject_role").notNull(),
  evidenceSpanIds: jsonb("evidence_span_ids").$type<string[]>().notNull(),
  confidence: real("confidence").notNull(),
  counterEvidenceSpanIds: jsonb("counter_evidence_span_ids").$type<string[]>().notNull(),
  source: text("source").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});
