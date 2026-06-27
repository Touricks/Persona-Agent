import { describe, expect, it } from "vitest";

import {
  analysisLensResponseSchema,
  correctionCanonicalMessageResponseSchema,
  personResponseSchema,
  speakerBindingResponseSchema
} from "@persona-agent/contracts";
import { createApp } from "../../apps/api/src/app.js";

describe("Identity API contract", () => {
  it("creates people, speaker bindings, analysis lenses, and correction canonical messages", async () => {
    const app = createApp();

    const personResponse = await app.request("/api/workspaces/ws_test/people", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        displayName: "Speaker One",
        aliases: ["说话人 1"],
        personType: "known_person"
      })
    });
    expect(personResponse.status).toBe(200);
    const personBody = personResponseSchema.parse(await personResponse.json());

    const bindingResponse = await app.request("/api/workspaces/ws_test/speaker-bindings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sourceDocumentId: "src_test",
        sourceSpeakerLabel: "说话人 1",
        action: "bind_existing",
        personId: personBody.data.person.id
      })
    });
    expect(bindingResponse.status).toBe(200);
    const bindingBody = speakerBindingResponseSchema.parse(await bindingResponse.json());
    expect(bindingBody.data.binding).toMatchObject({
      sourceSpeakerLabel: "说话人 1",
      action: "bind_existing",
      status: "confirmed",
      confirmedByUser: true
    });

    const lensResponse = await app.request("/api/workspaces/ws_test/analysis-lenses", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Learn speaker one",
        purpose: "learn_person",
        perspectivePersonId: personBody.data.person.id,
        targetPersonIds: [personBody.data.person.id],
        contextPersonIds: [],
        excludedPersonIds: []
      })
    });
    expect(lensResponse.status).toBe(200);
    expect(analysisLensResponseSchema.parse(await lensResponse.json()).data.analysisLens).toMatchObject({
      purpose: "learn_person",
      targetPersonIds: [personBody.data.person.id]
    });

    const correctionResponse = await app.request("/api/workspaces/ws_test/corrections", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        correctionId: "correction-1",
        speaker: "用户",
        text: "说话人 1 是同一个候选人。",
        replyTo: ["msg_20260610_0001"]
      })
    });
    expect(correctionResponse.status).toBe(200);
    expect(correctionCanonicalMessageResponseSchema.parse(await correctionResponse.json()).data.message).toMatchObject({
      message_id: "msg_correction-1",
      reply_to: ["msg_20260610_0001"]
    });
  });
});
