import { describe, expect, it } from "vitest";

import { planPersonaAnswer } from "@persona-agent/persona-core";
import type { PersonaDocument } from "@persona-agent/contracts";

const generatedAt = "2026-06-27T07:10:00.000Z";

describe("persona answer policy", () => {
  it("chooses direct or applied only when commit-pinned evidence is available", () => {
    const direct = planPersonaAnswer({
      personaDocument: personaDocument({ evidenceGaps: [] }),
      question: "What decision style is supported by this commit?",
      retrievedPatternIds: ["pattern_decision_1"],
      retrievedEvidenceRefIds: ["evref_answer"],
      policyVersion: "answer-policy-v1"
    });
    expect(direct).toMatchObject({
      mode: "direct",
      evidenceGapIds: [],
      policyVersion: "answer-policy-v1"
    });

    const applied = planPersonaAnswer({
      personaDocument: personaDocument({ evidenceGaps: [] }),
      question: "How should I apply this when writing feedback?",
      requestedMode: "applied",
      retrievedPatternIds: ["pattern_decision_1"],
      retrievedEvidenceRefIds: ["evref_answer"],
      policyVersion: "answer-policy-v1"
    });
    expect(applied.mode).toBe("applied");
    expect(applied.boundaryNotes.join(" ")).toContain("selected commit");
  });

  it("uses bounded or no_answer when evidence gaps prevent unsupported claims", () => {
    const bounded = planPersonaAnswer({
      personaDocument: personaDocument({
        evidenceGaps: [
          {
            id: "gap_answer",
            personId: "person_test",
            domain: "decision",
            description: "Decision evidence is thin for this question.",
            evidenceRefIds: ["evref_answer"],
            createdAt: generatedAt
          }
        ]
      }),
      question: "How should I apply this to a new situation?",
      requestedMode: "applied",
      retrievedPatternIds: ["pattern_decision_1"],
      retrievedEvidenceRefIds: ["evref_answer"],
      policyVersion: "answer-policy-v1"
    });
    expect(bounded).toMatchObject({
      mode: "bounded",
      evidenceGapIds: ["gap_answer"]
    });

    const unavailable = planPersonaAnswer({
      personaDocument: personaDocument({ evidenceGaps: [] }),
      question: "What relationship pattern is supported?",
      requestedMode: "direct",
      retrievedPatternIds: [],
      retrievedEvidenceRefIds: [],
      policyVersion: "answer-policy-v1"
    });
    expect(unavailable).toMatchObject({
      mode: "no_answer",
      evidenceGapIds: []
    });
  });

  it("does not translate lifecycle into probability language", () => {
    const blockedTerms = /\b(probability|confidence|score|percent|likely|unlikely)\b|%/iu;
    const result = planPersonaAnswer({
      personaDocument: personaDocument({ evidenceGaps: [] }),
      question: "How should I describe active patterns?",
      requestedMode: "applied",
      retrievedPatternIds: ["pattern_decision_1"],
      retrievedEvidenceRefIds: ["evref_answer"],
      policyVersion: "answer-policy-v1"
    });

    expect(result.boundaryNotes.join(" ")).not.toMatch(blockedTerms);
  });
});

function personaDocument(input: { evidenceGaps: PersonaDocument["evidenceGaps"] }): PersonaDocument {
  return {
    workspaceId: "ws_test",
    personId: "person_test",
    personaCommitId: "commit_answer",
    commitNumber: 1,
    coreProfile: {
      id: "core_answer",
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_answer",
      identityFacts: [],
      valueSystem: {},
      generatedAt
    },
    dialogueProfile: {
      personId: "person_test",
      snapshotId: "snap_answer",
      patterns: {},
      generatedAt
    },
    decisionProfile: {
      personId: "person_test",
      snapshotId: "snap_answer",
      patterns: {},
      generatedAt
    },
    relationshipMemories: [],
    topicMemories: [],
    evidenceGaps: input.evidenceGaps,
    dynamicContext: [],
    generatedAt
  };
}
