// Source import normalizer tests for Feishu transcript and canonical JSONL inputs.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  ConversationSourceNormalizationError,
  normalizeConversationSource
} from "./source-import";

// Reads the repository-owned Feishu transcript fixture.
function readReferenceFeishuTranscript(): string {
  return readFileSync(fileURLToPath(new URL("../../../docs/reference/input_example/feishu_input.txt", import.meta.url)), "utf8");
}

// Verifies the Feishu reference transcript produces ordered canonical messages and speaker summaries.
function expectFeishuTranscriptToNormalize(): void {
  const normalized = normalizeConversationSource({
    sourceFormat: "feishu_text",
    rawText: readReferenceFeishuTranscript(),
    filename: "feishu_input.txt"
  });

  expect(normalized.messages.length).toBeGreaterThan(40);
  expect(normalized.speakers.map((speaker) => speaker.sourceSpeakerLabel)).toEqual(["说话人 1", "说话人 2", "说话人 3"]);
  expect(normalized.messages[0]).toMatchObject({
    sourceMessageId: "source-msg-000001",
    orderIndex: 0,
    sourceSpeakerLabel: "说话人 1",
    parserQuality: "exact",
    messageType: "human_message"
  });
  expect(normalized.messages[0]?.text).toContain("哈喽");
  expect(normalized.messages[1]?.sourceSpeakerLabel).toBe("说话人 2");
  expect(normalized.qualityReport).toMatchObject({
    format: "feishu_text",
    status: "parsed",
    messageCount: normalized.messages.length,
    speakerCount: 3
  });
}

// Verifies canonical JSONL imports accept sourceSpeakerLabel/text rows and preserve source ids.
function expectCanonicalJsonlToNormalize(): void {
  const rawText = [
    JSON.stringify({
      sourceMessageId: "m1",
      sourceSpeakerLabel: "Interviewer",
      text: "Could you explain the tradeoff?",
      timestamp: "2026-06-30T00:00:00.000Z"
    }),
    JSON.stringify({
      sourceMessageId: "m2",
      speaker: "Candidate",
      text: "I would start from data ownership."
    })
  ].join("\n");

  const normalized = normalizeConversationSource({ sourceFormat: "canonical_jsonl", rawText });

  expect(normalized.messages).toHaveLength(2);
  expect(normalized.messages[0]).toMatchObject({
    sourceMessageId: "m1",
    sourceSpeakerLabel: "Interviewer",
    text: "Could you explain the tradeoff?"
  });
  expect(normalized.messages[0]?.timestamp?.toISOString()).toBe("2026-06-30T00:00:00.000Z");
  expect(normalized.speakers.map((speaker) => speaker.sourceSpeakerLabel)).toEqual(["Interviewer", "Candidate"]);
}

// Verifies malformed JSONL input is rejected with a failed quality report.
function expectCanonicalJsonlFailuresToCarryQuality(): void {
  try {
    normalizeConversationSource({
      sourceFormat: "canonical_jsonl",
      rawText: JSON.stringify({ speaker: "Candidate" })
    });
  } catch (error) {
    expect(error).toBeInstanceOf(ConversationSourceNormalizationError);
    const parserError = error as ConversationSourceNormalizationError;
    expect(parserError.qualityReport).toMatchObject({
      format: "canonical_jsonl",
      status: "failed",
      failureReason: "Line 1 must include non-empty sourceSpeakerLabel or speaker, plus non-empty text."
    });
    return;
  }

  throw new Error("Expected canonical JSONL parser to reject missing text.");
}

test("normalizes the reference Feishu transcript", expectFeishuTranscriptToNormalize);
test("normalizes canonical JSONL rows", expectCanonicalJsonlToNormalize);
test("returns quality details for malformed canonical JSONL", expectCanonicalJsonlFailuresToCarryQuality);
