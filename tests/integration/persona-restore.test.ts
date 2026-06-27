import { describe, expect, it } from "vitest";

import { createPersonaCommit, restorePersonaCommit } from "@persona-agent/persona-core";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";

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
