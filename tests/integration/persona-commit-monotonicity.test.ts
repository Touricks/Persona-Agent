import { describe, expect, it } from "vitest";

import { createPostgresPersonaRepository } from "@persona-agent/db";
import { assemblePersonaDocument, createPersonaCommit } from "@persona-agent/persona-core";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { personaCommitBuildRequest } from "../helpers/persona-commit-fixtures.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

describe("persona commit monotonicity", () => {
  it("allocates commit numbers monotonically from persisted head state", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      const workspaceId = "ws_persona-monotonic";
      const personId = "person_persona-monotonic";
      await clearPersonaCommitRows(database, workspaceId);

      const first = await saveCommit(repository, {
        workspaceId,
        personId,
        statement: "First commit.",
        expectedParentCommitId: null
      });
      const second = await saveCommit(repository, {
        workspaceId,
        personId,
        statement: "Second commit.",
        parent: first,
        expectedParentCommitId: first.commit.id
      });

      expect(first.commit.commitNumber).toBe(1);
      expect(second.commit.commitNumber).toBe(2);
      await expect(repository.getHead(workspaceId)).resolves.toMatchObject({
        activeCommitId: second.commit.id,
        activeCommitNumber: 2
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
    parent?: { commit: { id: string; commitNumber: number }; head: unknown };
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
