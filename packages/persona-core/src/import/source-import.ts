import { createHash } from "node:crypto";

import type {
  CanonicalInputMessage,
  CanonicalTimelineMessage,
  SourceDocument,
  SpeakerPersonBinding
} from "@persona-agent/contracts";
import { sourceDocumentSchema } from "@persona-agent/contracts";
import { deriveSuggestedSpeakerBindings } from "../identity/binding-policy.js";
import { buildImportQualityReport, type ImportQualityReport } from "./import-quality.js";
import { parseFeishuText, type FeishuParserWarning, type FeishuSourceSpan } from "./feishu-parser.js";
import { parseCanonicalJsonl, type JsonlRejection } from "./jsonl-parser.js";
import { buildCanonicalTimeline } from "./timeline-builder.js";

export interface NormalizeSourceImportInput {
  workspaceId: string;
  importFormat: "feishu_txt" | "jsonl" | "system_correction_jsonl";
  sourceDocumentId?: string;
  rawText: string;
  filename?: string;
  language?: string;
  createdAt: string;
}

export interface NormalizedSourceImport {
  sourceDocument: SourceDocument;
  canonicalMessages: CanonicalInputMessage[];
  timelineMessages: CanonicalTimelineMessage[];
  importQuality: ImportQualityReport;
  speakerBindings: SpeakerPersonBinding[];
  warnings: FeishuParserWarning[];
  rejections: JsonlRejection[];
}

export function normalizeSourceImport(input: NormalizeSourceImportInput): NormalizedSourceImport {
  const sourceDocumentId = input.sourceDocumentId ?? createStableSourceDocumentId(input.workspaceId, input.rawText);
  const parsed = parseRawSourceInput(input);
  const timelineMessages = buildCanonicalTimeline({
    sourceDocumentId,
    messages: parsed.messages,
    spans: parsed.spans,
    warnings: parsed.warnings
  });
  const importQuality = buildImportQualityReport({
    timeline: timelineMessages,
    warnings: parsed.warnings,
    rejections: parsed.rejections
  });
  const sourceDocument = sourceDocumentSchema.parse({
    id: sourceDocumentId,
    workspaceId: input.workspaceId,
    importFormat: input.importFormat,
    rawTextHash: createRawTextHash(input.rawText),
    createdAt: input.createdAt,
    parseStatus: importQuality.status,
    mergeStatus: importQuality.status === "failed" ? "failed" : "staged",
    ...(input.filename ? { filename: input.filename } : {}),
    ...(input.language ? { language: input.language } : {})
  });

  return {
    sourceDocument,
    canonicalMessages: parsed.messages,
    timelineMessages,
    importQuality,
    speakerBindings: deriveSuggestedSpeakerBindings({
      workspaceId: input.workspaceId,
      sourceDocumentId,
      timeline: timelineMessages
    }),
    warnings: parsed.warnings,
    rejections: parsed.rejections
  };
}

interface ParsedRawSourceInput {
  messages: CanonicalInputMessage[];
  spans: FeishuSourceSpan[];
  warnings: FeishuParserWarning[];
  rejections: JsonlRejection[];
}

function parseRawSourceInput(input: NormalizeSourceImportInput): ParsedRawSourceInput {
  if (input.importFormat === "feishu_txt") {
    const parsed = parseFeishuText({ text: input.rawText, timezoneOffset: "+08:00" });
    return {
      messages: parsed.messages,
      spans: parsed.spans,
      warnings: parsed.warnings,
      rejections: []
    };
  }

  const parsed = parseCanonicalJsonl({ text: input.rawText });
  return {
    messages: parsed.messages,
    spans: [],
    warnings: [],
    rejections: parsed.rejections
  };
}

function createStableSourceDocumentId(workspaceId: string, rawText: string): string {
  return `src_${stableHash(workspaceId, rawText)}`;
}

function createRawTextHash(rawText: string): string {
  return `sha256:${stableHash(rawText, rawText.length.toString())}`;
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
