import { describe, expect, test } from "vitest";

import { normalizeTranscript } from "@persona-agent/persona-core";

describe("timeline normalization", () => {
  test("normalizes WeChat-style text into speaker-neutral ordered messages", () => {
    const result = normalizeTranscript({
      sourceDocumentId: "src_1",
      sourceKind: "wechat_txt",
      text: "Alice\n2026/06/04 13:53\nhello\n\nBob\n2026/06/04 13:54\nhi"
    });

    expect(result.messages).toMatchObject([
      { sequenceIndex: 0, sourceSpeakerLabel: "Alice", sourceText: "hello" },
      { sequenceIndex: 1, sourceSpeakerLabel: "Bob", sourceText: "hi" }
    ]);
    expect(result.sourceSpeakers).toEqual(["Alice", "Bob"]);
    expect("role" in result.messages[0]!).toBe(false);
  });

  test("normalizes Feishu and meeting-style speaker timestamp lines", () => {
    const feishu = normalizeTranscript({
      sourceDocumentId: "src_1",
      sourceKind: "feishu_txt",
      text: "文字记录:\n说话人 1 00:08\n哈喽。\n\n说话人 2 00:10\n你好。"
    });
    const meeting = normalizeTranscript({
      sourceDocumentId: "src_2",
      sourceKind: "meeting_txt",
      text: "Mentor 00:01\nLook for evidence first.\n\nMe 00:03\nGot it."
    });

    expect(feishu.messages.map((message) => message.sourceSpeakerLabel)).toEqual(["说话人 1", "说话人 2"]);
    expect(meeting.messages.map((message) => message.sourceSpeakerLabel)).toEqual(["Mentor", "Me"]);
  });
});
