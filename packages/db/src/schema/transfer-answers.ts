import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const transferQuestions = pgTable("transfer_questions", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  questionText: text("question_text").notNull(),
  answerStatus: text("answer_status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const transferAnswers = pgTable("transfer_answers", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  questionId: text("question_id").notNull(),
  answerMode: text("answer_mode").notNull(),
  summary: text("summary").notNull(),
  directEvidence: jsonb("direct_evidence").$type<string[]>().notNull(),
  appliedGuidance: jsonb("applied_guidance").$type<string[]>().notNull(),
  boundaries: jsonb("boundaries").$type<string[]>().notNull(),
  usedCardIds: jsonb("used_card_ids").$type<string[]>().notNull(),
  citedEvidenceSpanIds: jsonb("cited_evidence_span_ids").$type<string[]>().notNull(),
  providerTraceRef: text("provider_trace_ref"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});
