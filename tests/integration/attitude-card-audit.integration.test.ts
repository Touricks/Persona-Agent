import { describe, expect, it } from "vitest";

import type { AttitudeCard, EvidenceSpan } from "@persona-agent/contracts";
import { InMemoryAttitudeCardRepository } from "@persona-agent/db";

import { createApp } from "../../apps/api/src/app.js";
import { createAttitudeCardService } from "../../apps/api/src/modules/attitude-cards/service.js";
import { createApiTestClient } from "../utils/api-client.js";

const now = "2026-06-20T10:00:00.000Z";

describe("attitude card audit API", () => {
  it("lists and transitions attitude card review status", async () => {
    const repository = new InMemoryAttitudeCardRepository();
    await repository.saveEvidenceSpans([evidence()]);
    await repository.saveCards([card()]);
    const app = createApp({
      attitudeCards: {
        service: createAttitudeCardService({ attitudeCards: repository })
      }
    });
    const client = createApiTestClient(app);

    const listResponse = await client.get("/api/workspaces/ws_1/attitude-cards");
    expect(listResponse.status).toBe(200);
    expect(((await listResponse.json()) as { cards: AttitudeCard[] }).cards[0]!.reviewStatus).toBe("proposed");

    const disabledResponse = await client.patch("/api/workspaces/ws_1/attitude-cards/card_1", {
      reviewStatus: "disabled",
      userEditedClaim: null
    });
    expect(disabledResponse.status).toBe(200);
    expect(((await disabledResponse.json()) as { reviewStatus: string }).reviewStatus).toBe("disabled");
    expect(await repository.listUsableCards("ws_1")).toHaveLength(0);

    const editedResponse = await client.patch("/api/workspaces/ws_1/attitude-cards/card_1", {
      reviewStatus: "edited",
      userEditedClaim: "Evidence should be checked before giving guidance."
    });
    expect(editedResponse.status).toBe(200);
    expect(((await editedResponse.json()) as { reviewStatus: string; workflowStatus: string }).workflowStatus).toBe(
      "answer_ready"
    );
    expect((await repository.listUsableCards("ws_1"))[0]!.userEditedClaim).toBe(
      "Evidence should be checked before giving guidance."
    );
  });
});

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
    reviewStatus: "proposed",
    userEditedClaim: null,
    createdAt: now,
    updatedAt: now
  };
}
