import { describe, expect, it } from "vitest";

import { composeTransferAnswerWithProvider, retrieveUsableEvidence } from "@persona-agent/persona-core";

import { createTestLlmProvider } from "../utils/test-llm-provider.js";

const now = "2026-06-20T10:00:00.000Z";

describe("provider-backed transfer answer composition", () => {
  it("uses provider generated summary while keeping evidence policy in core", async () => {
    const answer = await composeTransferAnswerWithProvider({
      workspaceId: "ws_1",
      questionId: "q_1",
      questionText: "How should I prepare?",
      provider: createTestLlmProvider({ summary: "LLM: collect evidence first, then adapt the guidance." }),
      retrieval: retrieveUsableEvidence({
        questionText: "How should I prepare?",
        cards: [
          {
            id: "card_1",
            workspaceId: "ws_1",
            title: "Evidence before advice",
            claim: "The target speaker asks for evidence before giving guidance.",
            category: "decision_style",
            supportKind: "direct_expression",
            evidenceSpanIds: ["ev_1"],
            confidence: 0.86,
            reviewStatus: "accepted",
            userEditedClaim: null,
            createdAt: now,
            updatedAt: now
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
      })
    });

    expect(answer.summary).toMatch(/^LLM:/);
    expect(answer.usedCardIds).toEqual(["card_1"]);
    expect(answer.citedEvidenceSpanIds).toEqual(["ev_1"]);
    expect(answer.providerTraceRef).toBe("test-request-1");
  });
});
