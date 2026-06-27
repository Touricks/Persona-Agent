import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  buildCanonicalTimeline,
  canStartExtractionForTimeline,
  confirmSpeakerBinding,
  correctionToCanonicalInputMessage,
  deriveSuggestedSpeakerBindings,
  parseFeishuText
} from "@persona-agent/persona-core";
import { v8FixturePaths } from "../helpers/v8.js";

describe("Speaker binding policy", () => {
  it("blocks extraction until every source speaker is confirmed, unknown, or ignored", () => {
    const parsed = parseFeishuText({
      text: readFileSync(v8FixturePaths.feishuReference, "utf8"),
      timezoneOffset: "+08:00"
    });
    const timeline = buildCanonicalTimeline({
      sourceDocumentId: "src_test",
      messages: parsed.messages,
      spans: parsed.spans,
      warnings: parsed.warnings
    });

    const suggestions = deriveSuggestedSpeakerBindings({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      timeline
    });

    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]).toMatchObject({
      sourceSpeakerLabel: "说话人 1",
      status: "suggested",
      confirmedByUser: false
    });
    expect(canStartExtractionForTimeline({ timeline, bindings: suggestions }).ok).toBe(false);

    const speakerOne = confirmSpeakerBinding({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      sourceSpeakerLabel: "说话人 1",
      action: "create_new",
      displayName: "Speaker One",
      confirmedAt: "2026-06-27T00:00:00.000Z"
    });
    const speakerTwo = confirmSpeakerBinding({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      sourceSpeakerLabel: "说话人 2",
      action: "unknown",
      confirmedAt: "2026-06-27T00:00:00.000Z"
    });

    expect(speakerOne.person).toMatchObject({
      displayName: "Speaker One",
      aliases: ["说话人 1"]
    });
    expect(
      canStartExtractionForTimeline({
        timeline,
        bindings: [speakerOne.binding, speakerTwo.binding]
      })
    ).toMatchObject({ ok: true });
  });

  it("represents user corrections as canonical conversation messages", () => {
    expect(
      correctionToCanonicalInputMessage({
        correctionId: "correction_1",
        timestamp: "2026-06-27T00:00:00.000Z",
        speaker: "用户",
        text: "说话人 1 是同一个候选人。",
        replyTo: ["msg_20260610_0001"]
      })
    ).toMatchObject({
      message_id: "msg_correction_1",
      reply_to: ["msg_20260610_0001"]
    });
  });
});
