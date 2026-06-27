import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

export const personaRepositoryCommitTable = pgTable(
  "persona_repository_commits",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    parentCommitId: text("parent_commit_id"),
    commitNumber: integer("commit_number").notNull(),
    trigger: text("trigger").notNull(),
    commitHash: text("commit_hash").notNull(),
    sourceManifest: jsonb("source_manifest").notNull(),
    pipelineManifest: jsonb("pipeline_manifest").notNull(),
    affectedPersonIds: jsonb("affected_person_ids").notNull(),
    snapshotRefs: jsonb("snapshot_refs").notNull(),
    changeSummary: jsonb("change_summary").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull()
  },
  (table) => [
    uniqueIndex("persona_commits_workspace_number_idx").on(table.workspaceId, table.commitNumber),
    uniqueIndex("persona_commits_workspace_hash_idx").on(table.workspaceId, table.commitHash),
    index("persona_commits_workspace_created_idx").on(table.workspaceId, table.createdAt)
  ]
);

export const personaSnapshotTable = pgTable(
  "persona_snapshots",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    commitId: text("commit_id").notNull(),
    personId: text("person_id").notNull(),
    coreProfile: jsonb("core_profile").notNull(),
    dialogueProfile: jsonb("dialogue_profile").notNull(),
    decisionProfile: jsonb("decision_profile").notNull(),
    relationshipMemories: jsonb("relationship_memories").notNull(),
    topicMemories: jsonb("topic_memories").notNull(),
    evidenceGaps: jsonb("evidence_gaps").notNull(),
    dynamicContext: jsonb("dynamic_context"),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull()
  },
  (table) => [uniqueIndex("persona_snapshots_workspace_commit_person_idx").on(table.workspaceId, table.commitId, table.personId)]
);

export const personaHeadTable = pgTable("persona_heads", {
  workspaceId: text("workspace_id").primaryKey(),
  activeCommitId: text("active_commit_id"),
  activeCommitNumber: integer("active_commit_number"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
});

export const personaDocumentTable = pgTable(
  "persona_documents",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    personId: text("person_id").notNull(),
    personaCommitId: text("persona_commit_id").notNull(),
    commitNumber: integer("commit_number").notNull(),
    coreProfile: jsonb("core_profile").notNull(),
    dialogueProfile: jsonb("dialogue_profile").notNull(),
    decisionProfile: jsonb("decision_profile").notNull(),
    relationshipMemories: jsonb("relationship_memories").notNull(),
    topicMemories: jsonb("topic_memories").notNull(),
    evidenceGaps: jsonb("evidence_gaps").notNull(),
    dynamicContext: jsonb("dynamic_context"),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull()
  },
  (table) => [uniqueIndex("persona_documents_workspace_commit_person_idx").on(table.workspaceId, table.personaCommitId, table.personId)]
);

export type PersonaRepositoryCommitRow = InferSelectModel<typeof personaRepositoryCommitTable>;
export type NewPersonaRepositoryCommitRow = InferInsertModel<typeof personaRepositoryCommitTable>;
export type PersonaSnapshotRow = InferSelectModel<typeof personaSnapshotTable>;
export type NewPersonaSnapshotRow = InferInsertModel<typeof personaSnapshotTable>;
export type PersonaHeadRow = InferSelectModel<typeof personaHeadTable>;
export type NewPersonaHeadRow = InferInsertModel<typeof personaHeadTable>;
export type PersonaDocumentRow = InferSelectModel<typeof personaDocumentTable>;
export type NewPersonaDocumentRow = InferInsertModel<typeof personaDocumentTable>;
