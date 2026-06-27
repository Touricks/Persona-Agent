import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

export const sourceDocumentTable = pgTable("source_documents", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  filename: text("filename"),
  importFormat: text("import_format").notNull(),
  rawText: text("raw_text").notNull(),
  rawTextHash: text("raw_text_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  language: text("language"),
  parseStatus: text("parse_status").notNull(),
  mergeStatus: text("merge_status").notNull(),
  mergedCommitId: text("merged_commit_id")
});

export const canonicalTimelineMessageTable = pgTable("canonical_timeline_messages", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  sourceDocumentId: text("source_document_id").notNull(),
  sourceMessageId: text("source_message_id").notNull(),
  orderIndex: integer("order_index").notNull(),
  timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
  sourceSpeakerLabel: text("source_speaker_label").notNull(),
  text: text("text").notNull(),
  replyTo: jsonb("reply_to").notNull(),
  sourceSpan: jsonb("source_span").notNull(),
  parserQuality: text("parser_quality"),
  threadId: text("thread_id"),
  messageType: text("message_type").notNull()
});

export const importQualityReportTable = pgTable("import_quality_reports", {
  sourceDocumentId: text("source_document_id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  status: text("status").notNull(),
  report: jsonb("report").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export type SourceDocumentRow = InferSelectModel<typeof sourceDocumentTable>;
export type NewSourceDocumentRow = InferInsertModel<typeof sourceDocumentTable>;
export type CanonicalTimelineMessageRow = InferSelectModel<typeof canonicalTimelineMessageTable>;
export type NewCanonicalTimelineMessageRow = InferInsertModel<typeof canonicalTimelineMessageTable>;
export type ImportQualityReportRow = InferSelectModel<typeof importQualityReportTable>;
export type NewImportQualityReportRow = InferInsertModel<typeof importQualityReportTable>;
