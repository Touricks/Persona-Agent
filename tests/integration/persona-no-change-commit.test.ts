import { describe, expect, it } from "vitest";

import { createPostgresPersonaRepository } from "@persona-agent/db";
import { assemblePersonaDocument, createPersonaCommit } from "@persona-agent/persona-core";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { personaCommitBuildRequest } from "../helpers/persona-commit-fixtures.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

describe("persona no-change commit", () => {
  it("persists an explicit no-change commit with auditable summary", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      const workspaceId = "ws_persona-no-change";
      const personId = "person_persona-no-change";
      await clearPersonaCommitRows(database, workspaceId);

      const created = createPersonaCommit({
        workspaceId,
        ...personaCommitBuildRequest({
          workspaceId,
          personId,
          statement: "Traceability still records this commit.",
          trigger: "no_change"
        })
      });
      expect(created.ok).toBe(true);
      if (!created.ok) {
        throw new Error("expected no-change commit");
      }
      const saved = await repository.saveCommitAtomic({
        commit: created.commit,
        snapshots: created.snapshots,
        documents: created.snapshots.map((snapshot) =>
          assemblePersonaDocument({ commit: created.commit, snapshot, generatedAt: created.commit.createdAt })
        ),
        expectedParentCommitId: null
      });

      expect(saved.commit.trigger).toBe("no_change");
      expect(saved.commit.changeSummary.changedPersonIds).toContain(personId);
      await expect(repository.listCommits(workspaceId)).resolves.toMatchObject([
        expect.objectContaining({ id: saved.commit.id, trigger: "no_change" })
      ]);
    });
  });
});
