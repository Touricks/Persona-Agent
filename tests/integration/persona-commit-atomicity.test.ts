import { describe, expect, it } from "vitest";

import { personaHeadSchema, personaRepositoryCommitSchema, personaSnapshotSchema } from "@persona-agent/contracts";
import { createPostgresPersonaRepository } from "@persona-agent/db";
import { createPersonaCommit } from "@persona-agent/persona-core";
import { assemblePersonaDocument } from "@persona-agent/persona-core";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { personaCommitBuildRequest } from "../helpers/persona-commit-fixtures.js";

const createdAt = "2026-06-27T00:00:00.000Z";

describe("persona commit atomicity", () => {
  it("creates a commit, snapshots, and head together without mutating the previous head on snapshot failure", () => {
    const previousHead = personaHeadSchema.parse({
      workspaceId: "ws_test",
      activeCommitId: "commit_previous",
      activeCommitNumber: 7,
      updatedAt: "2026-06-26T00:00:00.000Z"
    });
    const validInput = {
      workspaceId: "ws_test",
      parentCommit: {
        id: "commit_previous",
        commitNumber: 7
      },
      currentHead: previousHead,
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
      createdAt
    };

    const committed = createPersonaCommit(validInput);

    expect(committed.ok).toBe(true);
    if (!committed.ok) {
      throw new Error("expected persona commit to succeed");
    }
    expect(personaRepositoryCommitSchema.parse(committed.commit)).toMatchObject({
      workspaceId: "ws_test",
      parentCommitId: "commit_previous",
      commitNumber: 8,
      trigger: "source_merge",
      affectedPersonIds: ["person_test"],
      snapshotRefs: [{ personId: "person_test", snapshotId: committed.snapshots[0]?.id }]
    });
    expect(personaSnapshotSchema.parse(committed.snapshots[0])).toMatchObject({
      workspaceId: "ws_test",
      commitId: committed.commit.id,
      personId: "person_test",
      dynamicContext: []
    });
    expect(committed.head).toMatchObject({
      workspaceId: "ws_test",
      activeCommitId: committed.commit.id,
      activeCommitNumber: 8,
      updatedAt: createdAt
    });

    const failed = createPersonaCommit({
      ...validInput,
      snapshotSeeds: [
        {
          ...validInput.snapshotSeeds[0],
          personId: "person_other"
        }
      ]
    });

    expect(failed.ok).toBe(false);
    expect(failed.head).toEqual(previousHead);
  });

  it("persists commit, snapshots, documents, and head atomically through Postgres", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      const workspaceId = "ws_persona-atomic";
      await clearPersonaCommitRows(database, workspaceId);
      const created = createPersonaCommit({
        workspaceId,
        ...personaCommitBuildRequest({
          workspaceId,
          personId: "person_persona-atomic",
          statement: "Atomic commits require documents."
        })
      });
      expect(created.ok).toBe(true);
      if (!created.ok) {
        throw new Error("expected commit creation");
      }

      const saved = await repository.saveCommitAtomic({
        commit: created.commit,
        snapshots: created.snapshots,
        documents: created.snapshots.map((snapshot) =>
          assemblePersonaDocument({ commit: created.commit, snapshot, generatedAt: created.commit.createdAt })
        ),
        expectedParentCommitId: null
      });

      expect(saved.head).toMatchObject({
        workspaceId,
        activeCommitId: created.commit.id,
        activeCommitNumber: 1
      });
      await expect(repository.getDocument(workspaceId, "person_persona-atomic", created.commit.id)).resolves.toMatchObject({
        personaCommitId: created.commit.id
      });
    });
  });

  it("leaves the previous head active when commit finalization rejects incomplete documents", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      const workspaceId = "ws_persona-rollback";
      const personId = "person_persona-rollback";
      await clearPersonaCommitRows(database, workspaceId);
      const first = createPersonaCommit({
        workspaceId,
        ...personaCommitBuildRequest({ workspaceId, personId, statement: "First persisted head." })
      });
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

      const second = createPersonaCommit({
        workspaceId,
        ...personaCommitBuildRequest({ workspaceId, personId, statement: "This should not become head." }),
        parentCommit: { id: first.commit.id, commitNumber: first.commit.commitNumber },
        currentHead: first.head
      });
      expect(second.ok).toBe(true);
      if (!second.ok) {
        throw new Error("expected second commit");
      }

      await expect(
        repository.saveCommitAtomic({
          commit: second.commit,
          snapshots: second.snapshots,
          documents: [],
          expectedParentCommitId: first.commit.id
        })
      ).rejects.toThrow(/document/i);
      await expect(repository.getHead(workspaceId)).resolves.toMatchObject({
        activeCommitId: first.commit.id,
        activeCommitNumber: first.commit.commitNumber
      });
      await expect(repository.getCommit(workspaceId, second.commit.id)).resolves.toBeNull();
    });
  });
});
