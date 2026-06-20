import { jsonb, pgTable, real, text, timestamp } from "drizzle-orm/pg-core";

export const evidenceSpans = pgTable("evidence_spans", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  sourceDocumentId: text("source_document_id").notNull(),
  timelineMessageIds: jsonb("timeline_message_ids").$type<string[]>().notNull(),
  sourceSpeakerLabel: text("source_speaker_label").notNull(),
  boundRole: text("bound_role").notNull(),
  quote: text("quote").notNull(),
  sourceStartOffset: real("source_start_offset").notNull(),
  sourceEndOffset: real("source_end_offset").notNull(),
  supportKind: text("support_kind").notNull(),
  confidence: real("confidence").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const attitudeCards = pgTable("attitude_cards", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  title: text("title").notNull(),
  claim: text("claim").notNull(),
  category: text("category").notNull(),
  supportKind: text("support_kind").notNull(),
  evidenceSpanIds: jsonb("evidence_span_ids").$type<string[]>().notNull(),
  confidence: real("confidence").notNull(),
  reviewStatus: text("review_status").notNull(),
  userEditedClaim: text("user_edited_claim"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});
