import { describe, expect, it } from "vitest";

import { createPostgresPersonaRepository } from "@persona-agent/db";
import { assemblePersonaDocument, createPersonaCommit } from "@persona-agent/persona-core";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";
import { personaCommitBuildRequest } from "../helpers/persona-commit-fixtures.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

const firstAt = "2026-06-27T01:00:00.000Z";
const secondAt = "2026-06-27T01:10:00.000Z";

describe("persona document read reproducibility", () => {
  it("assembles a PersonaDocument by explicit commit without following the newer head", () => {
    const first = createPersonaCommit(
      commitInput({
        createdAt: firstAt,
        currentHead: emptyHead(),
        statement: "Prefers evidence anchored summaries."
      })
    );
    expect(first.ok).toBe(true);
    if (!first.ok) {
      throw new Error("expected first commit");
    }

    const second = createPersonaCommit(
      commitInput({
        createdAt: secondAt,
        parentCommit: { id: first.commit.id, commitNumber: first.commit.commitNumber },
        currentHead: first.head,
        statement: "Prefers concise operational summaries."
      })
    );
    expect(second.ok).toBe(true);
    if (!second.ok) {
      throw new Error("expected second commit");
    }

    const document = assemblePersonaDocument({
      commit: first.commit,
      snapshot: first.snapshots[0]!,
      generatedAt: "2026-06-27T02:00:00.000Z"
    });

    expect(second.head.activeCommitId).toBe(second.commit.id);
    expect(document).toMatchObject({
      personId: "person_test",
      personaCommitId: first.commit.id,
      commitNumber: first.commit.commitNumber
    });
    expect(document.coreProfile.identityFacts[0]?.statement).toBe("Prefers evidence anchored summaries.");
    expect(document.coreProfile.identityFacts[0]?.statement).not.toBe("Prefers concise operational summaries.");
  });

  it("reads a persisted historical PersonaDocument even after head moves forward", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      const workspaceId = "ws_persona-document-read";
      const personId = "person_persona-document-read";
      await clearPersonaCommitRows(database, workspaceId);
      const first = createPersonaCommit({
        workspaceId,
        ...personaCommitBuildRequest({
          workspaceId,
          personId,
          statement: "Historical document remains stable."
        })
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
        ...personaCommitBuildRequest({
          workspaceId,
          personId,
          statement: "Active head has different content."
        }),
        parentCommit: { id: first.commit.id, commitNumber: first.commit.commitNumber },
        currentHead: first.head
      });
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

      const historical = await repository.getDocument(workspaceId, personId, first.commit.id);
      const active = await repository.getActiveDocument(workspaceId, personId);
      expect(historical?.personaCommitId).toBe(first.commit.id);
      expect(active?.personaCommitId).toBe(second.commit.id);
      expect(historical?.coreProfile.identityFacts[0]?.statement).toBe("Historical document remains stable.");
      expect(active?.coreProfile.identityFacts[0]?.statement).toBe("Active head has different content.");
    });
  });
});

function emptyHead() {
  return {
    workspaceId: "ws_test",
    updatedAt: "2026-06-26T00:00:00.000Z"
  };
}

function commitInput(input: {
  createdAt: string;
  parentCommit?: { id: string; commitNumber: number };
  currentHead: ReturnType<typeof emptyHead>;
  statement: string;
}) {
  return {
    workspaceId: "ws_test",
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
        coreProfile: {
          ...coreProfileSeed("person_test"),
          identityFacts: [
            {
              statement: input.statement,
              assertionEvidenceRefIds: ["evref_test"]
            }
          ]
        },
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
