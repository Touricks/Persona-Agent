import { describe, expect, it } from "vitest";

import {
  attitudeCardSchema,
  evidenceSpanSchema,
  learnedPatternSummarySchema,
  listAttitudeCardsResponseSchema
} from "@persona-agent/contracts";

const now = "2026-06-20T10:00:00.000Z";

describe("attitude card contracts", () => {
  it("requires cards to cite at least one source evidence span", () => {
    const evidence = evidenceSpanSchema.parse({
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
    });

    expect(() =>
      attitudeCardSchema.parse({
        id: "card_1",
        workspaceId: "ws_1",
        title: "Evidence before advice",
        claim: "The target speaker asks for evidence before giving guidance.",
        category: "decision_style",
        supportKind: "direct_expression",
        evidenceSpanIds: [],
        confidence: 0.86,
        reviewStatus: "proposed",
        userEditedClaim: null,
        createdAt: now,
        updatedAt: now
      })
    ).toThrow();

    const card = attitudeCardSchema.parse({
      id: "card_1",
      workspaceId: "ws_1",
      title: "Evidence before advice",
      claim: "The target speaker asks for evidence before giving guidance.",
      category: "decision_style",
      supportKind: "direct_expression",
      evidenceSpanIds: [evidence.id],
      confidence: 0.86,
      reviewStatus: "proposed",
      userEditedClaim: null,
      createdAt: now,
      updatedAt: now
    });

    expect(
      listAttitudeCardsResponseSchema.parse({
        workflowStatus: "cards_review_required",
        cards: [card]
      }).cards
    ).toHaveLength(1);
  });

  it("summarizes usable and disabled card counts for standard UI", () => {
    const parsed = learnedPatternSummarySchema.parse({
      workspaceId: "ws_1",
      workflowStatus: "cards_review_required",
      summary: "1 usable learned pattern is available.",
      usableCardCount: 1,
      disabledCardCount: 1,
      patterns: [
        {
          id: "card_1",
          title: "Evidence before advice",
          claim: "The target speaker asks for evidence before giving guidance.",
          category: "decision_style",
          supportKind: "direct_expression",
          evidenceSpanIds: ["ev_1"],
          confidence: 0.86,
          reviewStatus: "proposed"
        }
      ],
      evidenceSpans: [
        {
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
        }
      ]
    });

    expect(parsed.usableCardCount).toBe(1);
    expect(parsed.disabledCardCount).toBe(1);
  });
});
