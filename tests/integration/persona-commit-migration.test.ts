import { describe, expect, it } from "vitest";

import { withMigratedDatabase } from "../helpers/queue-runtime.js";

describe("persona commit migrations", () => {
  it("creates commit, snapshot, head, and document tables with read-model indexes", async () => {
    await withMigratedDatabase(async (database) => {
      const tableResult = await database.pool.query<{ table_name: string }>(
        `
          select table_name
          from information_schema.tables
          where table_schema = 'public'
            and table_name = any($1::text[])
          order by table_name
        `,
        [["persona_repository_commits", "persona_snapshots", "persona_heads", "persona_documents"]]
      );
      expect(tableResult.rows.map((row) => row.table_name)).toEqual([
        "persona_documents",
        "persona_heads",
        "persona_repository_commits",
        "persona_snapshots"
      ]);

      const indexResult = await database.pool.query<{ indexname: string }>(
        `
          select indexname
          from pg_indexes
          where schemaname = 'public'
            and indexname = any($1::text[])
          order by indexname
        `,
        [
          [
            "persona_commits_workspace_hash_idx",
            "persona_commits_workspace_number_idx",
            "persona_documents_workspace_commit_person_idx",
            "persona_snapshots_workspace_commit_person_idx"
          ]
        ]
      );
      expect(indexResult.rows.map((row) => row.indexname)).toEqual([
        "persona_commits_workspace_hash_idx",
        "persona_commits_workspace_number_idx",
        "persona_documents_workspace_commit_person_idx",
        "persona_snapshots_workspace_commit_person_idx"
      ]);
    });
  });
});
