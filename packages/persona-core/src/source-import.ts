// Pure source import normalization for Feishu transcripts and canonical JSONL.
export type ConversationSourceFormat = "feishu_text" | "canonical_jsonl";
export type CanonicalParserQuality = "exact" | "normalized" | "warning";
export type CanonicalMessageType = "human_message" | "system_message" | "attachment_marker" | "unknown";
export type ImportQualityStatus = "parsed" | "warning" | "failed";

export interface NormalizeConversationSourceInput {
  sourceFormat: ConversationSourceFormat;
  rawText: string;
  filename?: string;
}

export interface CanonicalConversationMessageInput {
  sourceMessageId: string;
  orderIndex: number;
  timestamp?: Date;
  sourceSpeakerLabel: string;
  text: string;
  replyTo: string[];
  sourceSpan: Record<string, unknown>;
  parserQuality: CanonicalParserQuality;
  messageType: CanonicalMessageType;
}

export interface SourceSpeakerSummary {
  sourceSpeakerLabel: string;
  sampleText?: string;
  messageCount: number;
}

export interface ImportQualityReportSummary {
  format: ConversationSourceFormat;
  status: ImportQualityStatus;
  messageCount: number;
  speakerCount: number;
  warnings: string[];
  failureReason?: string;
}

export interface NormalizedConversationSource {
  messages: CanonicalConversationMessageInput[];
  speakers: SourceSpeakerSummary[];
  qualityReport: ImportQualityReportSummary;
}

interface FeishuTurnBuffer {
  sourceSpeakerLabel: string;
  timecode: string;
  startLine: number;
  textLines: string[];
}

interface ParsedTurnHeader {
  sourceSpeakerLabel: string;
  timecode: string;
}

export class ConversationSourceNormalizationError extends Error {
  readonly qualityReport: ImportQualityReportSummary;

  // Creates a parser error that carries the import quality payload for trace storage or API errors.
  constructor(message: string, qualityReport: ImportQualityReportSummary) {
    super(message);
    this.name = "ConversationSourceNormalizationError";
    this.qualityReport = qualityReport;
  }
}

// Normalizes a supported conversation source format into canonical source-local messages.
export function normalizeConversationSource(input: NormalizeConversationSourceInput): NormalizedConversationSource {
  if (input.sourceFormat === "feishu_text") {
    return normalizeFeishuText(input.rawText);
  }

  return normalizeCanonicalJsonl(input.rawText);
}

// Parses Feishu text exports into speaker turns and canonical message rows.
function normalizeFeishuText(rawText: string): NormalizedConversationSource {
  const lines = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const warnings: string[] = [];
  const messages: CanonicalConversationMessageInput[] = [];
  let currentTurn: FeishuTurnBuffer | undefined;
  let hasSeenTurn = false;

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();
    const header = parseFeishuTurnHeader(trimmed);

    if (header !== undefined) {
      if (currentTurn !== undefined) {
        flushFeishuTurn(messages, currentTurn, lineNumber - 1, warnings);
      }
      currentTurn = {
        sourceSpeakerLabel: header.sourceSpeakerLabel,
        timecode: header.timecode,
        startLine: lineNumber,
        textLines: []
      };
      hasSeenTurn = true;
      return;
    }

    if (!hasSeenTurn || currentTurn === undefined) {
      return;
    }

    if (trimmed.length > 0) {
      currentTurn.textLines.push(trimmed);
    }
  });

  if (currentTurn !== undefined) {
    flushFeishuTurn(messages, currentTurn, lines.length, warnings);
  }

  if (messages.length === 0) {
    throw normalizationFailure("feishu_text", "No speaker turns with text were found in the Feishu transcript.");
  }

  return buildNormalizedSource("feishu_text", messages, warnings);
}

// Parses a single Feishu speaker/timecode header line.
function parseFeishuTurnHeader(line: string): ParsedTurnHeader | undefined {
  if (line.length === 0) {
    return undefined;
  }

  const match = /^(?<speaker>.+?)\s+(?<timecode>\d{1,2}:\d{2}(?::\d{2})?)$/u.exec(line);
  const speaker = match?.groups?.speaker?.trim();
  const timecode = match?.groups?.timecode?.trim();

  if (speaker === undefined || timecode === undefined || speaker.length === 0) {
    return undefined;
  }

  return { sourceSpeakerLabel: speaker, timecode };
}

// Flushes one buffered Feishu turn into the canonical message list.
function flushFeishuTurn(
  messages: CanonicalConversationMessageInput[],
  turn: FeishuTurnBuffer,
  endLine: number,
  warnings: string[]
): void {
  const text = turn.textLines.join("\n").trim();
  if (text.length === 0) {
    warnings.push(`Skipped empty turn for ${turn.sourceSpeakerLabel} at ${turn.timecode}.`);
    return;
  }

  messages.push({
    sourceMessageId: stableSourceMessageId(messages.length),
    orderIndex: messages.length,
    sourceSpeakerLabel: turn.sourceSpeakerLabel,
    text,
    replyTo: [],
    sourceSpan: {
      startLine: turn.startLine,
      endLine,
      timecode: turn.timecode
    },
    parserQuality: "exact",
    messageType: "human_message"
  });
}

// Parses canonical JSONL source rows into canonical message rows.
function normalizeCanonicalJsonl(rawText: string): NormalizedConversationSource {
  const lines = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const messages: CanonicalConversationMessageInput[] = [];
  const sourceMessageIds = new Set<string>();

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      return;
    }

    const record = parseJsonlRecord(trimmed, lineNumber);
    const sourceSpeakerLabel = firstStringField(record, ["sourceSpeakerLabel", "speaker"]);
    const text = firstStringField(record, ["text"]);

    if (sourceSpeakerLabel === undefined || text === undefined) {
      throw normalizationFailure(
        "canonical_jsonl",
        `Line ${lineNumber} must include non-empty sourceSpeakerLabel or speaker, plus non-empty text.`
      );
    }

    const sourceMessageId = firstStringField(record, ["sourceMessageId"]) ?? stableSourceMessageId(messages.length);
    if (sourceMessageIds.has(sourceMessageId)) {
      throw normalizationFailure("canonical_jsonl", `Duplicate sourceMessageId '${sourceMessageId}' on line ${lineNumber}.`);
    }
    sourceMessageIds.add(sourceMessageId);

    messages.push(buildCanonicalJsonlMessage(record, sourceMessageId, sourceSpeakerLabel, text, messages.length, lineNumber));
  });

  if (messages.length === 0) {
    throw normalizationFailure("canonical_jsonl", "No canonical JSONL messages were found.");
  }

  return buildNormalizedSource("canonical_jsonl", messages, []);
}

// Parses one JSONL row into a plain record.
function parseJsonlRecord(line: string, lineNumber: number): Record<string, unknown> {
  try {
    const parsed = JSON.parse(line) as unknown;
    if (isRecord(parsed)) {
      return parsed;
    }
  } catch {
    throw normalizationFailure("canonical_jsonl", `Line ${lineNumber} is not valid JSON.`);
  }

  throw normalizationFailure("canonical_jsonl", `Line ${lineNumber} must be a JSON object.`);
}

// Builds one canonical message from a validated JSONL record.
function buildCanonicalJsonlMessage(
  record: Record<string, unknown>,
  sourceMessageId: string,
  sourceSpeakerLabel: string,
  text: string,
  orderIndex: number,
  lineNumber: number
): CanonicalConversationMessageInput {
  const parserQuality = firstStringField(record, ["parserQuality"]);
  const messageType = firstStringField(record, ["messageType"]);
  const timestamp = parseOptionalTimestamp(firstStringField(record, ["timestamp"]));
  const message: CanonicalConversationMessageInput = {
    sourceMessageId,
    orderIndex,
    sourceSpeakerLabel,
    text,
    replyTo: parseReplyTo(record.replyTo),
    sourceSpan: parseSourceSpan(record.sourceSpan, lineNumber),
    parserQuality: isCanonicalParserQuality(parserQuality) ? parserQuality : "normalized",
    messageType: isCanonicalMessageType(messageType) ? messageType : "human_message"
  };

  if (timestamp !== undefined) {
    message.timestamp = timestamp;
  }

  return message;
}

// Builds the aggregate normalizer output and speaker summary.
function buildNormalizedSource(
  format: ConversationSourceFormat,
  messages: CanonicalConversationMessageInput[],
  warnings: string[]
): NormalizedConversationSource {
  const speakers = summarizeSourceSpeakers(messages);
  const qualityReport: ImportQualityReportSummary = {
    format,
    status: warnings.length > 0 ? "warning" : "parsed",
    messageCount: messages.length,
    speakerCount: speakers.length,
    warnings
  };

  return { messages, speakers, qualityReport };
}

// Summarizes source-local speaker labels from canonical messages.
function summarizeSourceSpeakers(messages: CanonicalConversationMessageInput[]): SourceSpeakerSummary[] {
  const byLabel = new Map<string, SourceSpeakerSummary>();

  for (const message of messages) {
    const existing = byLabel.get(message.sourceSpeakerLabel);
    if (existing === undefined) {
      byLabel.set(message.sourceSpeakerLabel, {
        sourceSpeakerLabel: message.sourceSpeakerLabel,
        sampleText: message.text,
        messageCount: 1
      });
      continue;
    }

    existing.messageCount += 1;
  }

  return [...byLabel.values()];
}

// Creates a stable source-local message id from zero-based order.
function stableSourceMessageId(orderIndex: number): string {
  return `source-msg-${String(orderIndex + 1).padStart(6, "0")}`;
}

// Creates a failed quality report and throws the parser error.
function normalizationFailure(format: ConversationSourceFormat, failureReason: string): never {
  throw new ConversationSourceNormalizationError(failureReason, {
    format,
    status: "failed",
    messageCount: 0,
    speakerCount: 0,
    warnings: [],
    failureReason
  });
}

// Reads the first non-empty string field from a record.
function firstStringField(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return undefined;
}

// Converts optional ISO timestamp text into a Date.
function parseOptionalTimestamp(value: string | undefined): Date | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw normalizationFailure("canonical_jsonl", `Invalid timestamp '${value}'.`);
  }

  return parsed;
}

// Parses reply references into a string array.
function parseReplyTo(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

// Parses source-span metadata and adds the JSONL line when none is supplied.
function parseSourceSpan(value: unknown, lineNumber: number): Record<string, unknown> {
  if (isRecord(value)) {
    return value;
  }

  return { lineNumber };
}

// Checks whether a value is a parser-quality enum member.
function isCanonicalParserQuality(value: string | undefined): value is CanonicalParserQuality {
  return value === "exact" || value === "normalized" || value === "warning";
}

// Checks whether a value is a canonical message-type enum member.
function isCanonicalMessageType(value: string | undefined): value is CanonicalMessageType {
  return value === "human_message" || value === "system_message" || value === "attachment_marker" || value === "unknown";
}

// Narrows unknown JSON to a plain record.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
