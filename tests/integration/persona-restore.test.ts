import { describe, expect, it } from "vitest";

import { createPostgresPersonaRepository } from "@persona-agent/db";
import { createPersonaCommit, restorePersonaCommit } from "@persona-agent/persona-core";
import { assemblePersonaDocument } from "@persona-agent/persona-core";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

const createdAt = "2026-06-27T00:00:00.000Z";
const laterAt = "2026-06-27T00:10:00.000Z";

describe("persona restore commit", () => {
  it("creates a new restore commit from a target snapshot without changing the target commit", () => {
    const first = createPersonaCommit(commitInput({ createdAt, parentCommit: undefined, currentHead: emptyHead() }));
    expect(first.ok).toBe(true);
    if (!first.ok) {
      throw new Error("expected initial commit");
    }
    const second = createPersonaCommit(
      commitInput({
        createdAt: laterAt,
        parentCommit: { id: first.commit.id, commitNumber: first.commit.commitNumber },
        currentHead: first.head
      })
    );
    expect(second.ok).toBe(true);
    if (!second.ok) {
      throw new Error("expected second commit");
    }

    const restored = restorePersonaCommit({
      workspaceId: "ws_test",
      currentCommit: second.commit,
      currentHead: second.head,
      targetCommit: first.commit,
      targetSnapshots: first.snapshots,
      restoredAt: "2026-06-27T00:20:00.000Z"
    });

    expect(restored.ok).toBe(true);
    if (!restored.ok) {
      throw new Error("expected restore commit");
    }
    expect(restored.commit).toMatchObject({
      parentCommitId: second.commit.id,
      trigger: "restore",
      commitNumber: second.commit.commitNumber + 1,
      sourceManifest: first.commit.sourceManifest,
      pipelineManifest: first.commit.pipelineManifest
    });
    expect(restored.commit.id).not.toBe(first.commit.id);
    expect(restored.snapshots[0]?.coreProfile.valueSystem).toEqual(first.snapshots[0]?.coreProfile.valueSystem);
    expect(restored.snapshots[0]?.commitId).toBe(restored.commit.id);
    expect(first.commit.trigger).toBe("source_merge");
    expect(second.commit.trigger).toBe("source_merge");
  });

  it("persists restore as a new commit while preserving target and intermediate history", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      const workspaceId = "ws_persona-restore";
      await clearPersonaCommitRows(database, workspaceId);
      const first = createPersonaCommit(commitInput({ createdAt, parentCommit: undefined, currentHead: emptyHead(workspaceId), workspaceId }));
      expect(first.ok).toBe(true);
      if (!first.ok) {
        throw new Error("expected first commit");
      }
      await repository.saveCommitAtomic({
        commit: first.commit,
        snapshots: first.snapshots,
        documents: first.snapshots.map((snapshot) =>
          assemblePersonaDocument({ commit: first.commit, snapshot, generatedAt: first.commit.createdAt })
        ),
        expectedParentCommitId: null
      });

      const second = createPersonaCommit(
        commitInput({
          createdAt: laterAt,
          parentCommit: { id: first.commit.id, commitNumber: first.commit.commitNumber },
          currentHead: first.head,
          workspaceId
        })
      );
      expect(second.ok).toBe(true);
      if (!second.ok) {
        throw new Error("expected second commit");
      }
      await repository.saveCommitAtomic({
        commit: second.commit,
        snapshots: second.snapshots,
        documents: second.snapshots.map((snapshot) =>
          assemblePersonaDocument({ commit: second.commit, snapshot, generatedAt: second.commit.createdAt })
        ),
        expectedParentCommitId: first.commit.id
      });

      const restoreSeed = await repository.restoreCommitSeed(workspaceId, first.commit.id);
      expect(restoreSeed.targetCommit.id).toBe(first.commit.id);
      const restored = restorePersonaCommit({
        workspaceId,
        currentCommit: second.commit,
        currentHead: second.head,
        targetCommit: restoreSeed.targetCommit,
        targetSnapshots: restoreSeed.targetSnapshots,
        restoredAt: "2026-06-27T00:20:00.000Z"
      });
      expect(restored.ok).toBe(true);
      if (!restored.ok) {
        throw new Error("expected restore commit");
      }
      const savedRestore = await repository.saveCommitAtomic({
        commit: restored.commit,
        snapshots: restored.snapshots,
        documents: restored.snapshots.map((snapshot) =>
          assemblePersonaDocument({ commit: restored.commit, snapshot, generatedAt: restored.commit.createdAt })
        ),
        expectedParentCommitId: second.commit.id
      });

      expect(savedRestore.commit.trigger).toBe("restore");
      expect(savedRestore.commit.parentCommitId).toBe(second.commit.id);
      await expect(repository.getCommit(workspaceId, first.commit.id)).resolves.toMatchObject({ id: first.commit.id });
      await expect(repository.getCommit(workspaceId, second.commit.id)).resolves.toMatchObject({ id: second.commit.id });
      await expect(repository.getHead(workspaceId)).resolves.toMatchObject({ activeCommitId: restored.commit.id });
    });
  });

  it("rejects missing and cross-workspace restore targets without moving head", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      const workspaceId = "ws_persona-restore-errors";
      const otherWorkspaceId = "ws_persona-restore-other";
      await clearPersonaCommitRows(database, workspaceId);
      await clearPersonaCommitRows(database, otherWorkspaceId);

      const first = createPersonaCommit(commitInput({ createdAt, parentCommit: undefined, currentHead: emptyHead(workspaceId), workspaceId }));
      expect(first.ok).toBe(true);
      if (!first.ok) {
        throw new Error("expected first commit");
      }
      await repository.saveCommitAtomic({
        commit: first.commit,
        snapshots: first.snapshots,
        documents: first.snapshots.map((snapshot) =>
          assemblePersonaDocument({ commit: first.commit, snapshot, generatedAt: first.commit.createdAt })
        ),
        expectedParentCommitId: null
      });

      const other = createPersonaCommit(
        commitInput({ createdAt: laterAt, parentCommit: undefined, currentHead: emptyHead(otherWorkspaceId), workspaceId: otherWorkspaceId })
      );
      expect(other.ok).toBe(true);
      if (!other.ok) {
        throw new Error("expected other commit");
      }
      await repository.saveCommitAtomic({
        commit: other.commit,
        snapshots: other.snapshots,
        documents: other.snapshots.map((snapshot) =>
          assemblePersonaDocument({ commit: other.commit, snapshot, generatedAt: other.commit.createdAt })
        ),
        expectedParentCommitId: null
      });

      await expect(repository.restoreCommitSeed(workspaceId, "commit_missing-restore")).rejects.toThrow(/not found/i);
      await expect(repository.restoreCommitSeed(workspaceId, other.commit.id)).rejects.toThrow(/not found/i);
      await expect(repository.getHead(workspaceId)).resolves.toMatchObject({ activeCommitId: first.commit.id });
    });
  });
});

function emptyHead(workspaceId = "ws_test") {
  return {
    workspaceId,
    updatedAt: "2026-06-26T00:00:00.000Z"
  };
}

function commitInput(input: {
  createdAt: string;
  parentCommit?: { id: string; commitNumber: number };
  currentHead: ReturnType<typeof emptyHead>;
  workspaceId?: string;
}) {
  return {
    workspaceId: input.workspaceId ?? "ws_test",
    ...(input.parentCommit ? { parentCommit: input.parentCommit } : {}),
    currentHead: input.currentHead,
    trigger: "source_merge" as const,
    sourceManifest: {
      sourceDocumentIds: ["src_test"],
      sourceHashes: ["hash_source"]
    },
    pipelineManifest: {
      parserVersion: "parser-v1",
      windowPolicyVersion: "window-v1",
      extractorSchemaVersions: {
        core: "core-v1",
        dialogue: "dialogue-v1",
        decision: "decision-v1",
        relationship: "relationship-v1",
        topic: "topic-v1"
      },
      aggregationPolicyVersion: "aggregation-v1"
    },
    snapshotSeeds: [
      {
        personId: "person_test",
        coreProfile: coreProfileSeed("person_test"),
        dialogueProfile: emptyDialogueProfile("person_test"),
        decisionProfile: emptyDecisionProfile("person_test"),
        relationshipMemories: [],
        topicMemories: [],
        evidenceGaps: []
      }
    ],
    createdAt: input.createdAt
  };
}
