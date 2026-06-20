import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const evidenceGaps = pgTable("evidence_gaps", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  questionId: text("question_id").notNull(),
  questionText: text("question_text").notNull(),
  normalizedQuestion: text("normalized_question").notNull(),
  answerMode: text("answer_mode").notNull(),
  status: text("status").notNull(),
  similarQuestionCount: integer("similar_question_count").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});
