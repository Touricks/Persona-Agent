import { describe, expect, it } from "vitest";

import { correctionGuidanceSchema, createFeedbackRequestSchema, createFeedbackResponseSchema } from "@persona-agent/contracts";

describe("feedback and correction contracts", () => {
  it("validates feedback snapshots and generated correction guidance", () => {
    const request = createFeedbackRequestSchema.parse({
      feedbackType: "incorrect_or_incomplete",
      userDetails: "Too certain; cite the evidence boundary.",
      answerContextSnapshot: {
        summary: "Prepare with evidence.",
        answerMode: "bounded",
        boundaries: ["Evidence supports style only."],
        usedCardIds: ["card_1"],
        citedEvidenceSpanIds: ["ev_1"]
      }
    });
    expect(request.answerContextSnapshot.usedCardIds).toEqual(["card_1"]);

    expect(
      createFeedbackResponseSchema.parse({
        feedbackEventId: "fb_1",
        correctionGuidanceId: "corr_1",
        workflowStatus: "correction_available"
      }).workflowStatus
    ).toBe("correction_available");

    expect(
      correctionGuidanceSchema.parse({
        id: "corr_1",
        workspaceId: "ws_1",
        answerId: "ans_1",
        feedbackEventId: "fb_1",
        correctionKind: "too_certain",
        userNote: "Too certain",
        structuredGuidance: "State uncertainty and cite boundaries.",
        status: "active",
        createdAt: "2026-06-20T10:00:00.000Z",
        updatedAt: "2026-06-20T10:00:00.000Z"
      }).status
    ).toBe("active");
  });
});
