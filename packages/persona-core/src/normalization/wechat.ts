import type { ParsedTranscriptMessage } from "./types.js";

const wechatTimestampPattern = /^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}$/;

export function parseWechatTranscript(text: string): ParsedTranscriptMessage[] {
  const blocks = text.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  let cursor = 0;

  return blocks.flatMap((block) => {
    const lines = block.split(/\n/).map((line) => line.trim()).filter(Boolean);
    const start = text.indexOf(block, cursor);
    cursor = start + block.length;

    if (lines.length < 3 || !wechatTimestampPattern.test(lines[1]!)) {
      return [];
    }

    const sourceText = lines.slice(2).join("\n").trim();
    if (!sourceText) {
      return [];
    }

    return [
      {
        sourceSpeakerLabel: lines[0]!,
        sourceText,
        sourceStartOffset: Math.max(0, start),
        sourceEndOffset: Math.max(0, start) + block.length,
        parseConfidence: 0.92,
        parseWarnings: []
      }
    ];
  });
}
