import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { parseFeishuText } from "@persona-agent/persona-core";
import { v8FixturePaths } from "../helpers/v8.js";

describe("Feishu import parser", () => {
  it("converts Feishu transcript text into v8 canonical messages without guessing replies", () => {
    const text = readFileSync(v8FixturePaths.feishuReference, "utf8");

    const parsed = parseFeishuText({ text, timezoneOffset: "+08:00" });

    expect(parsed.messages).toHaveLength(6);
    expect(parsed.messages[0]).toMatchObject({
      message_id: expect.stringMatching(/^msg_/),
      timestamp: "2026-06-10T13:59:08+08:00",
      speaker: "说话人 1",
      text: "哈喽，面试官下午好。",
      reply_to: []
    });
    expect(parsed.messages.map((message) => message.reply_to)).toEqual([[], [], [], [], [], []]);
    expect(parsed.warnings).toContainEqual(
      expect.objectContaining({
        code: "reply_not_inferred",
        messageId: parsed.messages[0]?.message_id
      })
    );
  });
});
