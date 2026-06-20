import { describe, expect, it } from "vitest";

import { chooseAnswerMode, composeTransferAnswer, retrieveUsableEvidence } from "@persona-agent/persona-core";
import type { AttitudeCard, EvidenceSpan } from "@persona-agent/contracts";

const now = "2026-06-20T10:00:00.000Z";

describe("transfer answer policy", () => {
  it("retrieves only usable cards and composes bounded answers with citations", () => {
    const retrieval = retrieveUsableEvidence({
      questionText: "How should I prepare for a similar discussion?",
      cards: [card("card_1", "accepted"), card("card_2", "disabled")],
      evidenceSpans: [evidence()]
    });

    expect(retrieval.cards.map((item) => item.id)).toEqual(["card_1"]);
    expect(chooseAnswerMode(retrieval)).toBe("bounded");
    expect(composeTransferAnswer({ questionId: "q_1", workspaceId: "ws_1", retrieval }).citedEvidenceSpanIds).toEqual([
      "ev_1"
    ]);
  });

  it("returns no_answer when no reviewed evidence can support the question", () => {
    const retrieval = retrieveUsableEvidence({
      questionText: "What will the weather be tomorrow?",
      cards: [],
      evidenceSpans: []
    });

    expect(chooseAnswerMode(retrieval)).toBe("no_answer");
    expect(composeTransferAnswer({ questionId: "q_1", workspaceId: "ws_1", retrieval }).answerMode).toBe("no_answer");
  });
});

function card(id: AttitudeCard["id"], reviewStatus: AttitudeCard["reviewStatus"]): AttitudeCard {
  return {
    id,
    workspaceId: "ws_1",
    title: "Evidence before advice",
    claim: "The target speaker asks for evidence before giving guidance.",
    category: "decision_style",
    supportKind: "direct_expression",
    evidenceSpanIds: ["ev_1"],
    confidence: 0.86,
    reviewStatus,
    userEditedClaim: null,
    createdAt: now,
    updatedAt: now
  };
}

function evidence(): EvidenceSpan {
  return {
    id: "ev_1",
    workspaceId: "ws_1",
    sourceDocumentId: "src_1",
    timelineMessageIds: ["msg_1"],
    sourceSpeakerLabel: "Mentor",
    boundRole: "ideal_role",
    quote: "先看证据，再给建议。",
    sourceStartOffset: 0,
    sourceEndOffset: 12,
    supportKind: "direct_expression",
    confidence: 0.92,
    createdAt: now
  };
}
