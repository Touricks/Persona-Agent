import { describe, expect, it } from "vitest";

import { createPostgresPersonaRepository } from "@persona-agent/db";
import { assemblePersonaDocument, createPersonaCommit } from "@persona-agent/persona-core";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { personaCommitBuildRequest } from "../helpers/persona-commit-fixtures.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

describe("persona commit history", () => {
  it("lists persisted commits by monotonic commit number with audit manifests", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      const workspaceId = "ws_persona-history";
      const personId = "person_persona-history";
      await clearPersonaCommitRows(database, workspaceId);

      const first = await saveCommit(repository, {
        workspaceId,
        personId,
        statement: "First history item.",
        expectedParentCommitId: null
      });
      await saveCommit(repository, {
        workspaceId,
        personId,
        statement: "Second history item.",
        parent: first,
        expectedParentCommitId: first.commit.id
      });

      const commits = await repository.listCommits(workspaceId);
      expect(commits.map((commit) => commit.commitNumber)).toEqual([1, 2]);
      expect(commits.map((commit) => commit.trigger)).toEqual(["source_merge", "source_merge"]);
      expect(commits[0]).toMatchObject({
        sourceManifest: expect.objectContaining({ sourceDocumentIds: ["src_commit-fixture"] }),
        pipelineManifest: expect.objectContaining({ aggregationPolicyVersion: "aggregation-v1" }),
        snapshotRefs: [expect.objectContaining({ personId })]
      });
    });
  });
});

async function saveCommit(
  repository: ReturnType<typeof createPostgresPersonaRepository>,
  input: {
    workspaceId: string;
    personId: string;
    statement: string;
    expectedParentCommitId: string | null;
    parent?: { commit: { id: string; commitNumber: number }; head: { workspaceId: string; activeCommitId?: string; activeCommitNumber?: number; updatedAt: string } };
  }
) {
  const request = personaCommitBuildRequest({
    workspaceId: input.workspaceId,
    personId: input.personId,
    statement: input.statement
  });
  const created = createPersonaCommit({
    workspaceId: input.workspaceId,
    ...request,
    ...(input.parent
      ? {
          parentCommit: { id: input.parent.commit.id, commitNumber: input.parent.commit.commitNumber },
          currentHead: input.parent.head
        }
      : {})
  });
  expect(created.ok).toBe(true);
  if (!created.ok) {
    throw new Error("expected commit");
  }
  return repository.saveCommitAtomic({
    commit: created.commit,
    snapshots: created.snapshots,
    documents: created.snapshots.map((snapshot) =>
      assemblePersonaDocument({ commit: created.commit, snapshot, generatedAt: created.commit.createdAt })
    ),
    expectedParentCommitId: input.expectedParentCommitId
  });
}
