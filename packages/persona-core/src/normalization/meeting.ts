import type { ParsedTranscriptMessage } from "./types.js";

const meetingSpeakerLinePattern = /^(.+?)\s+\d{1,2}:\d{2}(?::\d{2})?$/;

export function parseMeetingTranscript(text: string): ParsedTranscriptMessage[] {
  const lines = text.split(/\n/);
  const messages: ParsedTranscriptMessage[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? "";
    const match = line.match(meetingSpeakerLinePattern);
    if (!match) {
      continue;
    }

    const speaker = match[1]!.trim();
    if (!speaker || speaker === "文字记录:") {
      continue;
    }

    const textLines: string[] = [];
    let nextIndex = index + 1;
    while (nextIndex < lines.length) {
      const nextLine = lines[nextIndex]?.trim() ?? "";
      if (meetingSpeakerLinePattern.test(nextLine)) {
        break;
      }
      if (nextLine) {
        textLines.push(nextLine);
      }
      nextIndex += 1;
    }

    if (textLines.length > 0) {
      const sourceText = textLines.join("\n");
      const sourceStartOffset = text.indexOf(line);
      messages.push({
        sourceSpeakerLabel: speaker,
        sourceText,
        sourceStartOffset: Math.max(0, sourceStartOffset),
        sourceEndOffset: Math.max(0, sourceStartOffset) + line.length + sourceText.length,
        parseConfidence: 0.84,
        parseWarnings: []
      });
    }
  }

  return messages;
}
