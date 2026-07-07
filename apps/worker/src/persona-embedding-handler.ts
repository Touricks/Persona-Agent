// Worker handler for the Transfer async embedding chain (ADR-020 Q6): loads the imported commit's
// PersonaDocument from Postgres (same commit-pinned read as the backfill CLI) and reuses the
// existing indexCommit(). Point ids are deterministic per (commit, refId), so retries upsert
// idempotently. Missing embedding runtime or a pending index result throws — BullMQ retries and
// the failed_final backstop is the backfill CLI (imports themselves never blocked on this queue).
import type { Pool } from "pg";
import { personaDocumentSchema, type PersonaDocument } from "@persona-memory/contracts";
import { indexPersonaEmbeddingsTaskSchema, type QueueTask } from "@persona-memory/contracts/queue";
import type { PersonaEmbeddingIndexer } from "./persona-embedding-indexer";
import { WorkerFinalValidationError } from "./errors";

export interface HandlePersonaEmbeddingTaskInput {
  pool: Pool;
  indexer: PersonaEmbeddingIndexer | undefined;
  task: QueueTask;
}

// Handles persona-embedding queue tasks by re-indexing one imported commit into qdrant.
export async function handlePersonaEmbeddingTask(input: HandlePersonaEmbeddingTaskInput): Promise<void> {
  const task = indexPersonaEmbeddingsTaskSchema.parse(input.task);
  if (input.indexer === undefined) {
    throw new Error(
      "EMBEDDING_*/QDRANT_URL are not configured on this worker — persona embedding indexing will retry; the backfill CLI reconciles finally-failed commits."
    );
  }

  const document = await loadCommitDocument(input.pool, task.payload.workspaceId, task.payload.personaCommitId);
  if (document === undefined) {
    // The commit row is gone (workspace deleted between import and indexing): no amount of retrying
    // brings it back, so fail final instead of burning attempts.
    throw new WorkerFinalValidationError(
      `Persona commit '${task.payload.personaCommitId}' has no document in workspace '${task.payload.workspaceId}'.`
    );
  }

  const summary = await input.indexer.indexCommit({
    workspaceId: task.payload.workspaceId,
    targetRoleId: task.payload.targetRoleId,
    personaCommitId: task.payload.personaCommitId,
    document
  });
  if (summary.status === "pending") {
    throw new Error(`Persona embedding indexing did not complete: ${summary.reason ?? "unknown reason"}`);
  }

  console.log(
    JSON.stringify({
      event: "persona_embeddings_indexed",
      workspaceId: task.payload.workspaceId,
      targetRoleId: task.payload.targetRoleId,
      personaCommitId: task.payload.personaCommitId,
      indexedCount: summary.indexedCount ?? 0,
      skippedCount: summary.skippedCount ?? 0
    })
  );
}

// Loads one commit-pinned PersonaDocument (the backfill CLI's --commit read, parameterized here).
async function loadCommitDocument(pool: Pool, workspaceId: string, personaCommitId: string): Promise<PersonaDocument | undefined> {
  const result = await pool.query<{
    targetRoleId: string;
    roleProfile: unknown;
    dialogueStyleProfile: unknown;
    decisionActionProfile: unknown;
    relationshipMemories: unknown;
    topicMemories: unknown;
  }>(
    `SELECT
       d.target_role_id AS "targetRoleId",
       d.role_profile AS "roleProfile",
       d.dialogue_style_profile AS "dialogueStyleProfile",
       d.decision_action_profile AS "decisionActionProfile",
       d.relationship_memories AS "relationshipMemories",
       d.topic_memories AS "topicMemories"
     FROM persona_documents d
     WHERE d.workspace_id = $1 AND d.persona_commit_id = $2`,
    [workspaceId, personaCommitId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    return undefined;
  }

  return personaDocumentSchema.parse({
    workspaceId,
    targetRoleId: row.targetRoleId,
    personaCommitId,
    roleProfile: row.roleProfile,
    dialogueStyleProfile: row.dialogueStyleProfile,
    decisionActionProfile: row.decisionActionProfile,
    relationshipMemories: row.relationshipMemories,
    topicMemories: row.topicMemories
  });
}
