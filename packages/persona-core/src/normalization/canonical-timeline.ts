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

function selectParser(input: TranscriptNormalizationInput): ParsedTranscriptMessage[] {
  if (input.sourceKind === "wechat_txt") {
    return parseWechatTranscript(input.text);
  }
  if (input.sourceKind === "feishu_txt") {
    return parseFeishuTranscript(input.text);
  }
  if (input.sourceKind === "meeting_txt") {
    return parseMeetingTranscript(input.text);
  }
  return [...parseWechatTranscript(input.text), ...parseFeishuTranscript(input.text), ...parseMeetingTranscript(input.text)];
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
