import { boolean, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

export const personTable = pgTable("people", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  displayName: text("display_name").notNull(),
  aliases: jsonb("aliases").notNull(),
  personType: text("person_type").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
});

export const speakerBindingTable = pgTable("speaker_person_bindings", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  sourceDocumentId: text("source_document_id").notNull(),
  sourceSpeakerId: text("source_speaker_id").notNull(),
  sourceSpeakerLabel: text("source_speaker_label").notNull(),
  personId: text("person_id"),
  action: text("action").notNull(),
  status: text("status").notNull(),
  confirmedByUser: boolean("confirmed_by_user").notNull(),
  confirmationEvidenceRefIds: jsonb("confirmation_evidence_ref_ids"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true })
});

export const analysisLensTable = pgTable("analysis_lenses", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  name: text("name").notNull(),
  purpose: text("purpose").notNull(),
  perspectivePersonId: text("perspective_person_id"),
  targetPersonIds: jsonb("target_person_ids").notNull(),
  contextPersonIds: jsonb("context_person_ids").notNull(),
  excludedPersonIds: jsonb("excluded_person_ids").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
});

export const correctionMessageTable = pgTable("canonical_correction_messages", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  messageId: text("message_id").notNull(),
  timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
  speaker: text("speaker").notNull(),
  text: text("text").notNull(),
  replyTo: jsonb("reply_to").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export type PersonRow = InferSelectModel<typeof personTable>;
export type NewPersonRow = InferInsertModel<typeof personTable>;
export type SpeakerBindingRow = InferSelectModel<typeof speakerBindingTable>;
export type NewSpeakerBindingRow = InferInsertModel<typeof speakerBindingTable>;
export type AnalysisLensRow = InferSelectModel<typeof analysisLensTable>;
export type NewAnalysisLensRow = InferInsertModel<typeof analysisLensTable>;
export type CorrectionMessageRow = InferSelectModel<typeof correctionMessageTable>;
export type NewCorrectionMessageRow = InferInsertModel<typeof correctionMessageTable>;
