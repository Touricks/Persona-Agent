import type { CanonicalTimelineMessage } from "@persona-agent/contracts";

import { parseFeishuTranscript } from "./feishu.js";
import { parseMeetingTranscript } from "./meeting.js";
import type {
  ParsedTranscriptMessage,
  TimelineNormalizationResult,
  TranscriptNormalizationInput
} from "./types.js";
import { parseWechatTranscript } from "./wechat.js";

function uniqueInOrder(values: string[]): string[] {
  return [...new Set(values)];
}

const feishuSpeakerLinePattern = /^说话人\s+\d+\s+\d{1,2}:\d{2}(?::\d{2})?$/m;
const wechatTimestampLinePattern = /^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}$/m;
const meetingSpeakerLinePattern = /^.+?\s+\d{1,2}:\d{2}(?::\d{2})?$/m;

export function detectTranscriptSourceKind(text: string): Exclude<TranscriptNormalizationInput["sourceKind"], "unknown_txt"> | "unknown_txt" {
  if (feishuSpeakerLinePattern.test(text)) {
    return "feishu_txt";
  }
  if (wechatTimestampLinePattern.test(text)) {
    return "wechat_txt";
  }
  if (meetingSpeakerLinePattern.test(text)) {
    return "meeting_txt";
  }
  return "unknown_txt";
}

function selectParser(input: TranscriptNormalizationInput): ParsedTranscriptMessage[] {
  const sourceKind = input.sourceKind === "unknown_txt" ? detectTranscriptSourceKind(input.text) : input.sourceKind;
  if (sourceKind === "wechat_txt") {
    return parseWechatTranscript(input.text);
  }
  if (sourceKind === "feishu_txt") {
    return parseFeishuTranscript(input.text);
  }
  if (sourceKind === "meeting_txt") {
    return parseMeetingTranscript(input.text);
  }

  const candidates = [
    parseWechatTranscript(input.text),
    parseFeishuTranscript(input.text),
    parseMeetingTranscript(input.text)
  ];
  return candidates.sort((left, right) => right.length - left.length)[0] ?? [];
}

export function normalizeTranscript(input: TranscriptNormalizationInput): TimelineNormalizationResult {
  const parsed = selectParser(input);
  const messages: CanonicalTimelineMessage[] = parsed.map((message, index) => ({
    id: `msg_${index + 1}`,
    sequenceIndex: index,
    sourceSpeakerLabel: message.sourceSpeakerLabel,
    sourceText: message.sourceText,
    sourceStartOffset: message.sourceStartOffset,
    sourceEndOffset: message.sourceEndOffset,
    parseConfidence: message.parseConfidence,
    parseWarnings: message.parseWarnings
  }));

  return {
    sourceDocumentId: input.sourceDocumentId,
    sourceSpeakers: uniqueInOrder(messages.map((message) => message.sourceSpeakerLabel)),
    messages,
    warnings: parsed.length === 0 ? ["No transcript messages could be normalized."] : []
  };
}
