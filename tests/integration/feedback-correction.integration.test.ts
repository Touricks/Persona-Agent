import { describe, expect, it } from "vitest";

import { InMemoryCorrectionGuidanceRepository } from "@persona-agent/db";

import { createApp } from "../../apps/api/src/app.js";
import { createCorrectionService } from "../../apps/api/src/modules/corrections/service.js";
import { createApiTestClient } from "../utils/api-client.js";

describe("feedback to correction guidance", () => {
  it("creates active correction guidance from dislike feedback", async () => {
    const corrections = new InMemoryCorrectionGuidanceRepository();
    const app = createApp({
      corrections: {
        service: createCorrectionService({ corrections })
      }
    });
    const client = createApiTestClient(app);

    const response = await client.post("/api/workspaces/ws_1/transfer-answers/ans_1/feedback", {
      feedbackType: "incorrect_or_incomplete",
      userDetails: "Too certain; show boundaries.",
      answerContextSnapshot: {
        summary: "Prepare with evidence.",
        answerMode: "bounded",
        boundaries: ["Evidence supports style only."],
        usedCardIds: ["card_1"],
        citedEvidenceSpanIds: ["ev_1"]
      }
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { correctionGuidanceId: string; workflowStatus: string };
    expect(body.workflowStatus).toBe("correction_available");

    const list = await client.get("/api/workspaces/ws_1/corrections");
    expect(list.status).toBe(200);
    expect(((await list.json()) as { corrections: Array<{ status: string }> }).corrections[0]!.status).toBe("active");
  });
});
