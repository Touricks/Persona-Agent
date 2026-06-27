import type { CanonicalTimelineMessage } from "@persona-agent/contracts";
import type { FeishuParserWarning } from "./feishu-parser.js";
import type { JsonlRejection } from "./jsonl-parser.js";

export interface ImportQualitySpeakerSummary {
  sourceSpeakerLabel: string;
  messageCount: number;
}

export interface ImportQualityReport {
  messageCount: number;
  speakerCount: number;
  speakers: ImportQualitySpeakerSummary[];
  warningCount: number;
  unresolvedReplyCount: number;
  invalidLineCount: number;
  duplicateMessageIds: string[];
  outOfOrderCount: number;
  status: "parsed" | "warning" | "failed";
}

export interface BuildImportQualityReportInput {
  timeline: CanonicalTimelineMessage[];
  warnings?: FeishuParserWarning[];
  rejections?: JsonlRejection[];
}

export function buildImportQualityReport(input: BuildImportQualityReportInput): ImportQualityReport {
  const duplicateMessageIds = findDuplicateMessageIds(input.timeline);
  const outOfOrderCount = countOutOfOrderMessages(input.timeline);
  const warningCount = input.warnings?.length ?? 0;
  const invalidLineCount = input.rejections?.length ?? 0;
  const unresolvedReplyCount = input.timeline.filter((message) => message.replyTo.length === 0).length;
  const speakers = summarizeSpeakers(input.timeline);

  return {
    messageCount: input.timeline.length,
    speakerCount: speakers.length,
    speakers,
    warningCount,
    unresolvedReplyCount,
    invalidLineCount,
    duplicateMessageIds,
    outOfOrderCount,
    status: resolveQualityStatus({
      messageCount: input.timeline.length,
      warningCount,
      invalidLineCount,
      duplicateCount: duplicateMessageIds.length,
      outOfOrderCount
    })
  };
}

function summarizeSpeakers(timeline: CanonicalTimelineMessage[]): ImportQualitySpeakerSummary[] {
  const counts = new Map<string, number>();
  for (const message of timeline) {
    counts.set(message.sourceSpeakerLabel, (counts.get(message.sourceSpeakerLabel) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([left], [right]) => left.localeCompare(right, "zh-Hans-CN"))
    .map(([sourceSpeakerLabel, messageCount]) => ({ sourceSpeakerLabel, messageCount }));
}

function findDuplicateMessageIds(timeline: CanonicalTimelineMessage[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const message of timeline) {
    if (seen.has(message.sourceMessageId)) {
      duplicates.add(message.sourceMessageId);
    }
    seen.add(message.sourceMessageId);
  }
  return [...duplicates].sort();
}

function countOutOfOrderMessages(timeline: CanonicalTimelineMessage[]): number {
  let count = 0;
  for (let index = 1; index < timeline.length; index += 1) {
    const previous = timeline[index - 1];
    const current = timeline[index];
    if (previous && current && current.timestamp < previous.timestamp) {
      count += 1;
    }
  }
  return count;
}

function resolveQualityStatus(input: {
  messageCount: number;
  warningCount: number;
  invalidLineCount: number;
  duplicateCount: number;
  outOfOrderCount: number;
}): "parsed" | "warning" | "failed" {
  if (input.messageCount === 0 || input.invalidLineCount > 0 || input.duplicateCount > 0) {
    return "failed";
  }
  if (input.warningCount > 0 || input.outOfOrderCount > 0) {
    return "warning";
  }
  return "parsed";
}
