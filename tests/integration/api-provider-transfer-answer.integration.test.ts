import { describe, expect, it } from "vitest";

import type { AttitudeCard, EvidenceSpan } from "@persona-agent/contracts";
import { InMemoryAttitudeCardRepository, InMemoryTransferAnswerRepository } from "@persona-agent/db";

import { createApp } from "../../apps/api/src/app.js";
import { createTransferAnswerService } from "../../apps/api/src/modules/transfer-answers/service.js";
import { createApiTestClient } from "../utils/api-client.js";
import { createTestLlmProvider } from "../utils/test-llm-provider.js";

const now = "2026-06-20T10:00:00.000Z";

describe("API provider-backed transfer answer", () => {
  it("persists provider generated answer text and trace metadata", async () => {
    const attitudeCards = new InMemoryAttitudeCardRepository();
    await attitudeCards.saveEvidenceSpans([evidence()]);
    await attitudeCards.saveCards([card()]);
    const transferAnswers = new InMemoryTransferAnswerRepository();
    const app = createApp({
      transferAnswers: {
        service: createTransferAnswerService({
          attitudeCards,
          transferAnswers,
          provider: createTestLlmProvider({ summary: "LLM API answer grounded in cited evidence." })
        })
      }
    });
    const client = createApiTestClient(app);

    const askResponse = await client.post("/api/workspaces/ws_1/transfer-questions", {
      questionText: "How should I prepare for a similar discussion?"
    });
    const ask = (await askResponse.json()) as { questionId: string };
    const answerResponse = await client.get(`/api/workspaces/ws_1/transfer-questions/${ask.questionId}/answer`);
    const answer = (await answerResponse.json()) as { summary: string; providerTraceRef: string | null };

    expect(answer.summary).toBe("LLM API answer grounded in cited evidence.");
    expect(answer.providerTraceRef).toBe("test-request-1");
  });
});

function card(): AttitudeCard {
  return {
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
