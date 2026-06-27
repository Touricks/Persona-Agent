import { describe, expect, it } from "vitest";

import type { PersonaHead } from "@persona-agent/contracts";
import { correctionToCanonicalInputMessage, createPersonaCommit } from "@persona-agent/persona-core";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";

const firstAt = "2026-06-27T03:00:00.000Z";
const correctionAt = "2026-06-27T03:15:00.000Z";

describe("persona correction commit", () => {
  it("records a user correction as a canonical conversation message and creates a child commit", () => {
    const initial = createPersonaCommit(
      commitInput({
        createdAt: firstAt,
        currentHead: emptyHead(),
        trigger: "source_merge",
        sourceDocumentIds: ["src_initial"],
        sourceHashes: ["hash_initial"],
        statement: "Uses long-form notes for decisions."
      })
    );
    expect(initial.ok).toBe(true);
    if (!initial.ok) {
      throw new Error("expected initial commit");
    }

    const correctionMessage = correctionToCanonicalInputMessage({
      correctionId: "correction-commit-1",
      timestamp: correctionAt,
      speaker: "Carrick",
      text: "Correction: I prefer compact decision notes with linked evidence.",
      replyTo: [initial.snapshots[0]!.id]
    });

    const corrected = createPersonaCommit(
      commitInput({
        createdAt: correctionAt,
        parentCommit: { id: initial.commit.id, commitNumber: initial.commit.commitNumber },
        currentHead: initial.head,
        trigger: "user_correction",
        sourceDocumentIds: ["src_correction"],
        sourceHashes: [correctionMessage.message_id],
        statement: "Prefers compact decision notes with linked evidence."
      })
    );

    expect(correctionMessage).toEqual({
      message_id: "msg_correction-commit-1",
      timestamp: correctionAt,
      speaker: "Carrick",
      text: "Correction: I prefer compact decision notes with linked evidence.",
      reply_to: [initial.snapshots[0]!.id]
    });
    expect(corrected.ok).toBe(true);
    if (!corrected.ok) {
      throw new Error("expected correction commit");
    }
    expect(corrected.commit).toMatchObject({
      parentCommitId: initial.commit.id,
      trigger: "user_correction",
      commitNumber: initial.commit.commitNumber + 1
    });
    expect(corrected.head.activeCommitId).toBe(corrected.commit.id);
    expect(initial.snapshots[0]?.coreProfile.identityFacts[0]?.statement).toBe("Uses long-form notes for decisions.");
    expect(corrected.snapshots[0]?.coreProfile.identityFacts[0]?.statement).toBe(
      "Prefers compact decision notes with linked evidence."
    );
  });
});

function emptyHead(): PersonaHead {
  return {
    workspaceId: "ws_test",
    updatedAt: "2026-06-26T00:00:00.000Z"
  };
}

function commitInput(input: {
  createdAt: string;
  parentCommit?: { id: string; commitNumber: number };
  currentHead: PersonaHead;
  trigger: "source_merge" | "user_correction";
  sourceDocumentIds: string[];
  sourceHashes: string[];
  statement: string;
}) {
  return {
    workspaceId: "ws_test",
    ...(input.parentCommit ? { parentCommit: input.parentCommit } : {}),
    currentHead: input.currentHead,
    trigger: input.trigger,
    sourceManifest: {
      sourceDocumentIds: input.sourceDocumentIds,
      sourceHashes: input.sourceHashes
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
