import { describe, expect, it } from "vitest";

import {
  askTransferQuestionRequestSchema,
  askTransferQuestionResponseSchema,
  getTransferAnswerResponseSchema
} from "@persona-agent/contracts";

describe("transfer answer contracts", () => {
  it("validates question submission and answer citation payloads", () => {
    expect(askTransferQuestionRequestSchema.parse({ questionText: "How should I prepare?" }).questionText).toContain(
      "prepare"
    );
    expect(
      askTransferQuestionResponseSchema.parse({
        questionId: "q_1",
        workflowStatus: "answer_generating",
        answerJobId: "job_1"
      }).answerJobId
    ).toBe("job_1");

    const answer = getTransferAnswerResponseSchema.parse({
      id: "ans_1",
      workspaceId: "ws_1",
      questionId: "q_1",
      answerMode: "bounded",
      summary: "Use evidence before guidance.",
      directEvidence: ["先看证据，再给建议。"],
      appliedGuidance: ["Prepare source material first."],
      boundaries: ["Evidence supports preparation style, not outcome prediction."],
      usedCardIds: ["card_1"],
      citedEvidenceSpanIds: ["ev_1"],
      providerTraceRef: null,
      createdAt: "2026-06-20T10:00:00.000Z",
      workflowStatus: "answer_complete"
    });

    expect(answer.answerMode).toBe("bounded");
    expect(answer.citedEvidenceSpanIds).toEqual(["ev_1"]);
  });
});
