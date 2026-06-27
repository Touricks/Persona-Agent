import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { canonicalTimelineMessageSchema } from "@persona-agent/contracts";
import { buildCanonicalTimeline, parseFeishuText } from "@persona-agent/persona-core";
import { v8FixturePaths } from "../helpers/v8.js";

describe("Canonical timeline builder", () => {
  it("creates stable internal message ids and source spans for repeated imports", () => {
    const parsed = parseFeishuText({
      text: readFileSync(v8FixturePaths.feishuReference, "utf8"),
      timezoneOffset: "+08:00"
    });

    const first = buildCanonicalTimeline({
      sourceDocumentId: "src_test",
      messages: parsed.messages,
      spans: parsed.spans,
      warnings: parsed.warnings
    });
    const second = buildCanonicalTimeline({
      sourceDocumentId: "src_test",
      messages: parsed.messages,
      spans: parsed.spans,
      warnings: parsed.warnings
    });

    expect(second.map((message) => message.id)).toEqual(first.map((message) => message.id));
    expect(first[0]).toMatchObject({
      sourceDocumentId: "src_test",
      sourceMessageId: parsed.messages[0]?.message_id,
      sourceSpeakerLabel: "说话人 1",
      replyTo: [],
      parserQuality: "warning",
      messageType: "human_message"
    });
    expect(first[0]?.sourceSpan).toMatchObject({
      lineStart: 8,
      lineEnd: 8
    });
    expect(first.map((message) => canonicalTimelineMessageSchema.parse(message))).toHaveLength(6);
  });
});
