import { jsonb, pgTable, text, timestamp, integer, real, boolean } from "drizzle-orm/pg-core";

export const personaWorkspaces = pgTable("persona_workspaces", {
  id: text("id").primaryKey(),
  displayName: text("display_name").notNull(),
  primaryLanguage: text("primary_language").notNull(),
  selfOrientation: text("self_orientation"),
  targetOrientation: text("target_orientation"),
  orientationNotes: text("orientation_notes"),
  orientationAssumptionLabel: text("orientation_assumption_label").notNull().default("user_provided_assumption"),
  personalityDimensionSet: text("personality_dimension_set").notNull().default("combined_mbti_ocean"),
  workflowStatus: text("workflow_status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const sourceDocuments = pgTable("source_documents", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  fileName: text("file_name").notNull(),
  sourceKind: text("source_kind").notNull(),
  rawTextRef: text("raw_text_ref").notNull(),
  contentHash: text("content_hash").notNull(),
  uploadStatus: text("upload_status").notNull(),
  parseStatus: text("parse_status").notNull(),
  rawText: text("raw_text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const canonicalTimelineMessages = pgTable("canonical_timeline_messages", {
  id: text("id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull(),
  sequenceIndex: integer("sequence_index").notNull(),
  sourceSpeakerLabel: text("source_speaker_label").notNull(),
  sourceText: text("source_text").notNull(),
  timestamp: timestamp("message_timestamp", { withTimezone: true }),
  sourceStartOffset: integer("source_start_offset").notNull(),
  sourceEndOffset: integer("source_end_offset").notNull(),
  parseConfidence: real("parse_confidence").notNull(),
  parseWarnings: jsonb("parse_warnings").$type<string[]>().notNull().default([])
});

export const speakerBindings = pgTable("speaker_bindings", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  sourceSpeakerLabel: text("source_speaker_label").notNull(),
  role: text("role").notNull(),
  displayLabel: text("display_label").notNull(),
  confirmedByUser: boolean("confirmed_by_user").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});
