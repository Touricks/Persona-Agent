import { describe, expect, it } from "vitest";

import {
  InMemoryAttitudeCardRepository,
  InMemoryEvidenceGapRepository,
  InMemoryTransferAnswerRepository
} from "@persona-agent/db";

import { createApp } from "../../apps/api/src/app.js";
import { createEvidenceGapService } from "../../apps/api/src/modules/evidence-gaps/service.js";
import { createTransferAnswerService } from "../../apps/api/src/modules/transfer-answers/service.js";
import { createApiTestClient } from "../utils/api-client.js";
import { createTestLlmProvider } from "../utils/test-llm-provider.js";

describe("unsupported transfer questions create evidence gaps", () => {
  it("persists and aggregates no-answer questions without creating persona facts", async () => {
    const attitudeCards = new InMemoryAttitudeCardRepository();
    const evidenceGaps = new InMemoryEvidenceGapRepository();
    const transferAnswers = new InMemoryTransferAnswerRepository();
    const app = createApp({
      evidenceGaps: { service: createEvidenceGapService({ evidenceGaps }) },
      transferAnswers: {
        service: createTransferAnswerService({
          attitudeCards,
          evidenceGaps,
          transferAnswers,
          provider: createTestLlmProvider({ summary: "LLM: no reviewed evidence supports this question." })
        })
      }
    });
    const client = createApiTestClient(app);

    await client.post("/api/workspaces/ws_1/transfer-questions", {
      questionText: "What will the WEATHER be tomorrow?"
    });
    await client.post("/api/workspaces/ws_1/transfer-questions", {
      questionText: "what will the weather be tomorrow"
    });

    const response = await client.get("/api/workspaces/ws_1/evidence-gaps");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { gaps: Array<{ normalizedQuestion: string; similarQuestionCount: number }> };
    expect(body.gaps).toHaveLength(2);
    expect(body.gaps.map((gap) => gap.normalizedQuestion)).toEqual([
      "what will the weather be tomorrow",
      "what will the weather be tomorrow"
    ]);
    expect(body.gaps.every((gap) => gap.similarQuestionCount === 2)).toBe(true);
  });
});
