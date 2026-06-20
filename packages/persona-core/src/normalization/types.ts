import type { CanonicalTimelineMessage } from "@persona-agent/contracts";

export type TranscriptSourceKind = "wechat_txt" | "feishu_txt" | "meeting_txt" | "unknown_txt";

export interface TranscriptNormalizationInput {
  sourceDocumentId: string;
  sourceKind: TranscriptSourceKind;
  text: string;
}

export interface ParsedTranscriptMessage {
  sourceSpeakerLabel: string;
  sourceText: string;
  sourceStartOffset: number;
  sourceEndOffset: number;
  timestamp?: string;
  parseConfidence: number;
  parseWarnings: string[];
}

export interface TimelineNormalizationResult {
  sourceDocumentId: string;
  sourceSpeakers: string[];
  messages: CanonicalTimelineMessage[];
  warnings: string[];
}
