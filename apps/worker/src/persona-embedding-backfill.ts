// Backfill/reconcile CLI for the persona memory vector cache (ADR-018/E4). Re-indexes persona
// commits into qdrant on demand: builds where indexing was pending (embedding runtime missing or
// qdrant down) are healed here, and because point ids are deterministic per (commit, refId) a
// reconcile pass over an already-indexed commit adds zero new points.
// Usage:
//   pnpm --filter @persona-memory/worker exec tsx src/persona-embedding-backfill.ts \
//     --workspace <workspaceId> [--role <targetRoleId>] [--commit <personaCommitId>]
// Default scope: every ACTIVE head commit in the workspace (add --commit for one specific commit).
import { Pool } from "pg";
import { personaDocumentSchema, type PersonaDocument } from "@persona-memory/contracts";
import { createPersonaEmbeddingIndexer } from "./persona-embedding-indexer";

const defaultDatabaseUrl = "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";

interface BackfillTarget {
  workspaceId: string;
  targetRoleId: string;
  personaCommitId: string;
  document: PersonaDocument;
}

// Parses --key value CLI pairs into a record.
function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (key?.startsWith("--") === true && value !== undefined) {
      args[key.slice(2)] = value;
    }
  }

  return args;
}

// Loads the persona documents in scope: one commit, one role's active head, or all active heads.
async function loadTargets(pool: Pool, args: Record<string, string>): Promise<BackfillTarget[]> {
  const workspaceId = args.workspace;
  if (workspaceId === undefined) {
    throw new Error("--workspace is required.");
  }
  const conditions: string[] = ["d.workspace_id = $1"];
  const values: string[] = [workspaceId];
  if (args.commit !== undefined) {
    values.push(args.commit);
    conditions.push(`d.persona_commit_id = $${values.length}`);
  } else {
    conditions.push("d.persona_commit_id IN (SELECT active_commit_id FROM persona_heads WHERE workspace_id = $1 AND active_commit_id IS NOT NULL)");
  }
  if (args.role !== undefined) {
    values.push(args.role);
    conditions.push(`d.target_role_id = $${values.length}`);
  }
  const result = await pool.query<{
    workspaceId: string;
    targetRoleId: string;
    personaCommitId: string;
    documentVersion: string;
    roleProfile: unknown;
    dialogueStyleProfile: unknown;
    decisionActionProfile: unknown;
    relationshipMemories: unknown;
    topicMemories: unknown;
  }>(
    `SELECT d.workspace_id AS "workspaceId", d.target_role_id AS "targetRoleId", d.persona_commit_id AS "personaCommitId",
            d.document_version AS "documentVersion", d.role_profile AS "roleProfile",
            d.dialogue_style_profile AS "dialogueStyleProfile", d.decision_action_profile AS "decisionActionProfile",
            d.relationship_memories AS "relationshipMemories", d.topic_memories AS "topicMemories"
     FROM persona_documents d
     WHERE ${conditions.join(" AND ")}
     ORDER BY d.generated_at ASC`,
    values
  );

  return result.rows.map((row) => ({
    workspaceId: row.workspaceId,
    targetRoleId: row.targetRoleId,
    personaCommitId: row.personaCommitId,
    document: personaDocumentSchema.parse({
      workspaceId: row.workspaceId,
      targetRoleId: row.targetRoleId,
      personaCommitId: row.personaCommitId,
      roleProfile: row.roleProfile,
      dialogueStyleProfile: row.dialogueStyleProfile,
      decisionActionProfile: row.decisionActionProfile,
      relationshipMemories: row.relationshipMemories,
      topicMemories: row.topicMemories
    })
  }));
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const indexer = createPersonaEmbeddingIndexer(process.cwd());
  if (indexer === undefined) {
    throw new Error("EMBEDDING_* / QDRANT_URL are not configured — backfill requires the real embedding runtime (no mocks).");
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? defaultDatabaseUrl });
  try {
    const targets = await loadTargets(pool, args);
    if (targets.length === 0) {
      process.stdout.write("no persona documents in scope\n");
      return;
    }
    for (const target of targets) {
      const summary = await indexer.indexCommit(target);
      process.stdout.write(
        `${summary.status} commit=${summary.personaCommitId} role=${summary.targetRoleId} indexed=${summary.indexedCount ?? 0} skipped=${summary.skippedCount ?? 0}${summary.reason === undefined ? "" : ` reason=${summary.reason}`}\n`
      );
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
