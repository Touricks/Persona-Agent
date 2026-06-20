import { describe, expect, it } from "vitest";

import type { AttitudeCard, EvidenceSpan } from "@persona-agent/contracts";
import { buildLearnedPatternSummary } from "@persona-agent/persona-core";

const now = "2026-06-20T10:00:00.000Z";

const evidence: EvidenceSpan = {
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

describe("learned pattern summary", () => {
  it("excludes disabled cards from standard usable patterns", () => {
    const cards: AttitudeCard[] = [
      card("card_1", "proposed"),
      card("card_2", "disabled")
    ];

    const summary = buildLearnedPatternSummary({
      workspaceId: "ws_1",
      cards,
      evidenceSpans: [evidence]
    });

    expect(summary.usableCardCount).toBe(1);
    expect(summary.disabledCardCount).toBe(1);
    expect(summary.patterns.map((pattern) => pattern.id)).toEqual(["card_1"]);
    expect(summary.summary).toContain("1 usable");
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
