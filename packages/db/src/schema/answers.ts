import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

export const answerTraceTable = pgTable("answer_traces", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  personaCommitId: text("persona_commit_id").notNull(),
  lensId: text("lens_id"),
  question: text("question").notNull(),
  retrievedPatternIds: jsonb("retrieved_pattern_ids").notNull(),
  retrievedEvidenceRefIds: jsonb("retrieved_evidence_ref_ids").notNull(),
  evidenceGapIds: jsonb("evidence_gap_ids").notNull(),
  boundaryNotes: jsonb("boundary_notes").notNull(),
  policyVersion: text("policy_version").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const personaAnswerTable = pgTable("persona_answers", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  personId: text("person_id").notNull(),
  personaCommitId: text("persona_commit_id").notNull(),
  question: text("question").notNull(),
  mode: text("mode").notNull(),
  answer: text("answer").notNull(),
  traceId: text("trace_id").notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull()
});

export const answerEvidenceGapTable = pgTable("answer_evidence_gaps", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  personId: text("person_id").notNull(),
  answerTraceId: text("answer_trace_id").notNull(),
  domain: text("domain").notNull(),
  description: text("description").notNull(),
  evidenceRefIds: jsonb("evidence_ref_ids").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export type AnswerTraceRow = InferSelectModel<typeof answerTraceTable>;
export type NewAnswerTraceRow = InferInsertModel<typeof answerTraceTable>;
export type PersonaAnswerRow = InferSelectModel<typeof personaAnswerTable>;
export type NewPersonaAnswerRow = InferInsertModel<typeof personaAnswerTable>;
export type AnswerEvidenceGapRow = InferSelectModel<typeof answerEvidenceGapTable>;
export type NewAnswerEvidenceGapRow = InferInsertModel<typeof answerEvidenceGapTable>;
