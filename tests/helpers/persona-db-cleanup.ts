import type { DatabaseRuntime } from "@persona-agent/db";

export async function clearPersonaCommitRows(database: DatabaseRuntime, workspaceId: string): Promise<void> {
  await database.pool.query("delete from persona_documents where workspace_id = $1", [workspaceId]);
  await database.pool.query("delete from persona_snapshots where workspace_id = $1", [workspaceId]);
  await database.pool.query("delete from persona_heads where workspace_id = $1", [workspaceId]);
  await database.pool.query("delete from persona_repository_commits where workspace_id = $1", [workspaceId]);
}
