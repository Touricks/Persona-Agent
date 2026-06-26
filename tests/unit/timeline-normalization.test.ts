import { readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import { detectTranscriptSourceKind, normalizeTranscript } from "@persona-agent/persona-core";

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

  test("auto-detects Feishu transcript headers without treating them as speakers", () => {
    const text = readFileSync("reference/input_example/feishu_log.txt", "utf8");
    const result = normalizeTranscript({
      sourceDocumentId: "src_1",
      sourceKind: "unknown_txt",
      text
    });

    expect(detectTranscriptSourceKind(text)).toBe("feishu_txt");
    expect(result.messages).toHaveLength(157);
    expect(result.sourceSpeakers).toEqual(["说话人 1", "说话人 2", "说话人 3"]);
    expect(result.sourceSpeakers).not.toContain("文字记录:");
    expect(result.messages[0]).toMatchObject({
      sequenceIndex: 0,
      sourceSpeakerLabel: "说话人 1",
      sourceText: "哈喽，面试官下午好。"
    });
  });

  test("auto-detects WeChat-style demo transcripts without meeting-parser duplicates", () => {
    const result = normalizeTranscript({
      sourceDocumentId: "src_1",
      sourceKind: "unknown_txt",
      text: "Mentor\n2026/06/19 10:00\n先看证据，再给建议。\n\nStudent\n2026/06/19 10:01\n我会整理材料。"
    });

    expect(result.messages).toHaveLength(2);
    expect(result.sourceSpeakers).toEqual(["Mentor", "Student"]);
  });
});
