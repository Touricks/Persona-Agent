import { describe, expect, it } from "vitest";

import { assemblePersonaDocument, createPersonaCommit } from "@persona-agent/persona-core";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";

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
