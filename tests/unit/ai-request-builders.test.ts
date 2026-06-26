import { describe, expect, it } from "vitest";

import {
  buildAttitudeCardExtractionRequest,
  buildCorrectionGuidanceRequest,
  buildMemoryPatchRequest,
  buildPersonalityMemoryExtractionRequest,
  buildTransferAnswerExpressionRequest,
  demoWorkspaceFixture,
  transferQuestionEvalSet
} from "@persona-agent/ai";

describe("AI request builders", () => {
  it("builds all LLM-facing request types from package-owned templates", () => {
    const fixture = demoWorkspaceFixture("ws_demo");
    const question = transferQuestionEvalSet.questions[0]!;

    const extraction = buildAttitudeCardExtractionRequest({
      workspaceId: "ws_demo",
      sourceDocumentId: "src_demo",
      timelineMessages: fixture.timelineMessages,
      speakerBindings: fixture.speakerBindings
    });
    const transfer = buildTransferAnswerExpressionRequest({
      workspaceId: "ws_demo",
      questionId: "q_demo",
      questionText: question.questionText,
      answerMode: question.expectedMode,
      cards: fixture.cards,
      evidenceSpans: fixture.evidenceSpans,
      activeGuidance: [],
      memoryEntries: []
    });
    const correction = buildCorrectionGuidanceRequest({
      workspaceId: "ws_demo",
      answerId: "ans_demo",
      feedbackType: "too_certain",
      userDetails: "Too certain",
      answerContextSnapshot: {
        summary: "Draft",
        answerMode: "bounded",
        boundaries: [],
        usedCardIds: ["card_1"],
        citedEvidenceSpanIds: ["ev_1"]
      }
    });
    const memory = buildMemoryPatchRequest({
      workspaceId: "ws_demo",
      corrections: fixture.corrections
    });
    const personalityMemory = buildPersonalityMemoryExtractionRequest({
      workspaceId: "ws_demo",
      dimensionSet: "combined_mbti_ocean",
      orientationSnapshot: {
        selfOrientation: "ENFP high openness",
        targetOrientation: "INTJ high conscientiousness",
        orientationNotes: "Use as assumption only.",
        assumptionLabel: "user_provided_assumption",
        evidenceOverrideAllowed: false
      },
      timelineMessages: fixture.timelineMessages,
      speakerBindings: fixture.speakerBindings,
      evidenceSpans: fixture.evidenceSpans,
      attitudeCards: fixture.cards,
      corrections: fixture.corrections,
      evidenceGaps: fixture.evidenceGaps
    });

    expect(extraction.templateId).toBe("attitude_card.extraction.v1");
    expect(transfer.responseName).toBe("transfer_answer_expression");
    expect(correction.templateId).toBe("correction_guidance.v1");
    expect(memory.responseName).toBe("memory_patch");
    expect(personalityMemory.responseName).toBe("personality_memory_extraction");
  });
});
