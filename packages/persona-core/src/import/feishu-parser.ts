import { createHash } from "node:crypto";

import type { CanonicalInputMessage } from "@persona-agent/contracts";

export interface FeishuParserWarning {
  code: "reply_not_inferred" | "unparsed_line";
  messageId?: string;
  lineNumber?: number;
  detail: string;
}

export interface FeishuSourceSpan {
  messageId: string;
  startOffset: number;
  endOffset: number;
  lineStart: number;
  lineEnd: number;
}

export interface ParseFeishuTextInput {
  text: string;
  timezoneOffset?: string;
}

export interface ParsedFeishuText {
  messages: CanonicalInputMessage[];
  spans: FeishuSourceSpan[];
  warnings: FeishuParserWarning[];
}

const headerPattern = /(?<year>\d{4})年(?<month>\d{1,2})月(?<day>\d{1,2})日\s+(?<period>上午|下午)\s+(?<hour>\d{1,2}):(?<minute>\d{2})/u;
const messageHeaderPattern = /^(?<speaker>说话人\s+\d+)\s+(?<minute>\d{1,2}):(?<second>\d{2})$/u;

export function parseFeishuText(input: ParseFeishuTextInput): ParsedFeishuText {
  const sourceStart = parseSourceStart(input.text, input.timezoneOffset ?? "+08:00");
  const lines = splitLinesWithOffsets(input.text);
  const messages: CanonicalInputMessage[] = [];
  const spans: FeishuSourceSpan[] = [];
  const warnings: FeishuParserWarning[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line) {
      continue;
    }

    const headerMatch = line.text.match(messageHeaderPattern);
    if (!headerMatch?.groups) {
      continue;
    }

    const contentLines: typeof lines = [];
    let cursor = index + 1;
    while (cursor < lines.length) {
      const nextLine = lines[cursor];
      if (!nextLine || nextLine.text.trim().length === 0) {
        cursor += 1;
        continue;
      }
      if (messageHeaderPattern.test(nextLine.text)) {
        break;
      }
      contentLines.push(nextLine);
      cursor += 1;
    }

    const text = contentLines.map((contentLine) => contentLine.text.trim()).join("\n").trim();
    if (text.length === 0) {
      warnings.push({
        code: "unparsed_line",
        lineNumber: line.lineNumber,
        detail: "Feishu message header has no text content."
      });
      index = cursor - 1;
      continue;
    }

    const speaker = headerMatch.groups.speaker;
    const minute = headerMatch.groups.minute;
    const second = headerMatch.groups.second;
    if (!speaker || !minute || !second) {
      warnings.push({
        code: "unparsed_line",
        lineNumber: line.lineNumber,
        detail: "Feishu message header is missing speaker or offset fields."
      });
      index = cursor - 1;
      continue;
    }

    const timestamp = addOffsetToSourceStart(sourceStart, Number(minute), Number(second));
    const messageId = createStableMessageId(timestamp, speaker, text);
    messages.push({
      message_id: messageId,
      timestamp,
      speaker,
      text,
      reply_to: []
    });
    warnings.push({
      code: "reply_not_inferred",
      messageId,
      lineNumber: line.lineNumber,
      detail: "Feishu txt export does not provide a reliable reply edge for this message."
    });

    const firstContentLine = contentLines[0] ?? line;
    const lastContentLine = contentLines.at(-1) ?? line;
    spans.push({
      messageId,
      startOffset: firstContentLine.startOffset,
      endOffset: lastContentLine.endOffset,
      lineStart: firstContentLine.lineNumber,
      lineEnd: lastContentLine.lineNumber
    });

    index = cursor - 1;
  }

  return { messages, spans, warnings };
}

interface SourceStart {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  timezoneOffset: string;
}

interface LineWithOffset {
  text: string;
  startOffset: number;
  endOffset: number;
  lineNumber: number;
}

function parseSourceStart(text: string, timezoneOffset: string): SourceStart {
  const match = text.match(headerPattern);
  if (!match?.groups) {
    throw new Error("Feishu transcript header must include source date and start time.");
  }

  const rawHour = Number(match.groups.hour);
  const hour = match.groups.period === "下午" && rawHour < 12 ? rawHour + 12 : rawHour;
  return {
    year: Number(match.groups.year),
    month: Number(match.groups.month),
    day: Number(match.groups.day),
    hour,
    minute: Number(match.groups.minute),
    timezoneOffset
  };
}

function addOffsetToSourceStart(sourceStart: SourceStart, minuteOffset: number, secondOffset: number): string {
  const date = new Date(
    Date.UTC(
      sourceStart.year,
      sourceStart.month - 1,
      sourceStart.day,
      sourceStart.hour,
      sourceStart.minute + minuteOffset,
      secondOffset
    )
  );

  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hour = String(date.getUTCHours()).padStart(2, "0");
  const minute = String(date.getUTCMinutes()).padStart(2, "0");
  const second = String(date.getUTCSeconds()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}:${second}${sourceStart.timezoneOffset}`;
}

function createStableMessageId(timestamp: string, speaker: string, text: string): string {
  const hash = createHash("sha256").update(`${timestamp}\n${speaker}\n${text}`).digest("hex").slice(0, 16);
  return `msg_${hash}`;
}

function splitLinesWithOffsets(text: string): LineWithOffset[] {
  const lines: LineWithOffset[] = [];
  let offset = 0;
  const rawLines = text.split(/\n/u);
  for (const [index, rawLine] of rawLines.entries()) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    lines.push({
      text: line.trim(),
      startOffset: offset,
      endOffset: offset + rawLine.length,
      lineNumber: index + 1
    });
    offset += rawLine.length + 1;
  }
  return lines;
}
