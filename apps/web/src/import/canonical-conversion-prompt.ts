// Canonical JSONL conversion prompt assets for the Import workflow.
// Single source of truth for the copyable "convert with your own AI agent" prompt,
// the compact field reference rendered in the Import UI, and the fix-it prompt
// generated when a canonical JSONL import fails server-side parsing.
// The field contract below mirrors packages/persona-core/src/source-import.ts
// (normalizeCanonicalJsonl); update both together when the parser contract changes.

export interface CanonicalFieldReferenceRow {
  field: string;
  required: boolean;
  rule: string;
}

// Compact per-line field contract rendered as the schema reference table in the Import UI.
export const CANONICAL_FIELD_REFERENCE: ReadonlyArray<CanonicalFieldReferenceRow> = [
  { field: "sourceSpeakerLabel", required: true, rule: 'Non-empty string. Alias "speaker" is also accepted.' },
  { field: "text", required: true, rule: "Non-empty string. Escape inner newlines as \\n inside the JSON string." },
  { field: "sourceMessageId", required: false, rule: "Unique string per file. Omit it to let the importer generate stable ids." },
  { field: "timestamp", required: false, rule: "ISO 8601 datetime (e.g. 2026-06-10T13:59:00Z). Invalid values fail the import; omit when unknown." },
  { field: "messageType", required: false, rule: 'One of "human_message" | "system_message" | "attachment_marker" | "unknown". Defaults to "human_message".' },
  { field: "parserQuality", required: false, rule: 'One of "exact" | "normalized" | "warning". Defaults to "normalized".' },
  { field: "replyTo", required: false, rule: "Array of sourceMessageId strings this message replies to." },
  { field: "sourceSpan", required: false, rule: "Object locating the message in the original material (e.g. page, line, timecode)." }
];

// One valid example line shown in the Import UI schema reference.
export const CANONICAL_EXAMPLE_LINE =
  '{"sourceSpeakerLabel":"Speaker 1","text":"Let\'s review the launch plan.","timestamp":"2026-06-10T13:59:00Z","messageType":"human_message"}';

const FIELD_CONTRACT_BLOCK = CANONICAL_FIELD_REFERENCE.map(
  (row) => `- "${row.field}" (${row.required ? "REQUIRED" : "optional"}): ${row.rule}`
).join("\n");

// Full copyable prompt that instructs an external AI agent to convert any
// conversation-like material into canonical JSONL accepted by the importer.
export const CANONICAL_CONVERSION_PROMPT = `You are a data formatter. Convert the conversation material I provide (chat export, meeting transcript, interview notes, email thread, or similar) into Canonical JSONL for import into PersonaHub.

OUTPUT FORMAT
Produce JSON Lines: exactly one JSON object per line, each representing one message, in chronological order.

Fields per line:
${FIELD_CONTRACT_BLOCK}

STRICT RULES
1. Output ONLY the JSONL lines. No markdown code fences, no commentary, no headers, no trailing notes.
2. Do NOT wrap the lines in a JSON array. Each line must be an independent JSON object.
3. One message per line. If a speaker turn spans multiple paragraphs, keep it as one message with newlines escaped as \\n inside the "text" string.
4. Keep the original language of the material. Do not translate, summarize, or paraphrase message text.
5. If you set "sourceMessageId", every value must be unique within the file. When unsure, omit the field entirely.
6. Only include "timestamp" when the material clearly states one; format it as ISO 8601. Never invent timestamps.
7. Use the speaker names exactly as they appear in the material for "sourceSpeakerLabel". If speakers are unnamed, use stable labels like "Speaker 1", "Speaker 2".
8. Skip non-message content (page headers, footers, keyword lists, decorative separators). Represent file/image attachments as a message with "messageType": "attachment_marker" and a short description in "text".

EXAMPLE OUTPUT (two lines)
{"sourceSpeakerLabel":"Speaker 1","text":"Let's review the launch plan.","timestamp":"2026-06-10T13:59:00Z"}
{"sourceSpeakerLabel":"Speaker 2","text":"Agreed.\\nI'll share the checklist first.","replyTo":[]}

SELF-CHECK BEFORE ANSWERING
- Every line parses as a standalone JSON object.
- Every line has non-empty "sourceSpeakerLabel" (or "speaker") and non-empty "text".
- No code fences, no array brackets, no comments anywhere in the output.
- Any "sourceMessageId" values are unique; any "timestamp" values are valid ISO 8601.

Here is the material to convert:`;

export interface CanonicalImportFailure {
  message: string;
  issues?: Array<{ path: string; message: string }> | undefined;
}

// Builds the fix-it prompt copied after a failed canonical JSONL import so the
// user can hand the exact server errors back to their AI agent for correction.
export function buildCanonicalFixItPrompt(failure: CanonicalImportFailure): string {
  const issueLines = (failure.issues ?? []).map((issue) => `- ${issue.path}: ${issue.message}`);
  const errorBlock = [`- ${failure.message}`, ...issueLines].join("\n");

  return `The Canonical JSONL you produced earlier was rejected by the PersonaHub importer. Fix it and output the corrected file.

IMPORTER ERRORS (line numbers refer to the JSONL you produced)
${errorBlock}

FORMAT CONTRACT (one JSON object per line)
${FIELD_CONTRACT_BLOCK}

STRICT RULES
1. Output ONLY the corrected JSONL lines. No markdown code fences, no commentary, no JSON array wrapper.
2. Keep all messages, their order, and their original-language text unchanged unless a fix requires editing that exact line.
3. Ensure every "sourceMessageId" is unique, every "timestamp" is valid ISO 8601 (or removed), and every line has non-empty "sourceSpeakerLabel" (or "speaker") plus non-empty "text".`;
}
