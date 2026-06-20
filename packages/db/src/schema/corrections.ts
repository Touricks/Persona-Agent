import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const feedbackEvents = pgTable("feedback_events", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  answerId: text("answer_id").notNull(),
  feedbackType: text("feedback_type").notNull(),
  userDetails: text("user_details").notNull(),
  answerContextSnapshot: jsonb("answer_context_snapshot").notNull(),
  usedCardIds: jsonb("used_card_ids").$type<string[]>().notNull(),
  citedEvidenceSpanIds: jsonb("cited_evidence_span_ids").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const correctionGuidance = pgTable("correction_guidance", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  answerId: text("answer_id").notNull(),
  feedbackEventId: text("feedback_event_id").notNull(),
  correctionKind: text("correction_kind").notNull(),
  userNote: text("user_note").notNull(),
  structuredGuidance: text("structured_guidance").notNull(),
  status: text("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});
