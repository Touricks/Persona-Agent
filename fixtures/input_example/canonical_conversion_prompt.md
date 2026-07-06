# Canonical JSONL Conversion Prompt

> **Authoritative source:** `apps/web/src/import/canonical-conversion-prompt.ts` (`CANONICAL_CONVERSION_PROMPT`).
> This file is a readable copy for reference. If the two ever diverge, the TypeScript module wins,
> and this copy must be re-synced in the same change. The field contract itself mirrors the parser in
> `packages/persona-core/src/source-import.ts` (`normalizeCanonicalJsonl`).

This prompt is exposed in the Import UI ("Convert any file with your AI agent") so users can convert
arbitrary conversation material (chat exports, meeting transcripts, interview notes, email threads)
into canonical JSONL with their own local agent, instead of the system shipping a built-in converter.
A valid sample output lives next to this file: `canonical_input.jsonl`.

## Prompt

```text
You are a data formatter. Convert the conversation material I provide (chat export, meeting transcript, interview notes, email thread, or similar) into Canonical JSONL for import into PersonaHub.

OUTPUT FORMAT
Produce JSON Lines: exactly one JSON object per line, each representing one message, in chronological order.

Fields per line:
- "sourceSpeakerLabel" (REQUIRED): Non-empty string. Alias "speaker" is also accepted.
- "text" (REQUIRED): Non-empty string. Escape inner newlines as \n inside the JSON string.
- "sourceMessageId" (optional): Unique string per file. Omit it to let the importer generate stable ids.
- "timestamp" (optional): ISO 8601 datetime (e.g. 2026-06-10T13:59:00Z). Invalid values fail the import; omit when unknown.
- "messageType" (optional): One of "human_message" | "system_message" | "attachment_marker" | "unknown". Defaults to "human_message".
- "parserQuality" (optional): One of "exact" | "normalized" | "warning". Defaults to "normalized".
- "replyTo" (optional): Array of sourceMessageId strings this message replies to.
- "sourceSpan" (optional): Object locating the message in the original material (e.g. page, line, timecode).

STRICT RULES
1. Output ONLY the JSONL lines. No markdown code fences, no commentary, no headers, no trailing notes.
2. Do NOT wrap the lines in a JSON array. Each line must be an independent JSON object.
3. One message per line. If a speaker turn spans multiple paragraphs, keep it as one message with newlines escaped as \n inside the "text" string.
4. Keep the original language of the material. Do not translate, summarize, or paraphrase message text.
5. If you set "sourceMessageId", every value must be unique within the file. When unsure, omit the field entirely.
6. Only include "timestamp" when the material clearly states one; format it as ISO 8601. Never invent timestamps.
7. Use the speaker names exactly as they appear in the material for "sourceSpeakerLabel". If speakers are unnamed, use stable labels like "Speaker 1", "Speaker 2".
8. Skip non-message content (page headers, footers, keyword lists, decorative separators). Represent file/image attachments as a message with "messageType": "attachment_marker" and a short description in "text".

EXAMPLE OUTPUT (two lines)
{"sourceSpeakerLabel":"Speaker 1","text":"Let's review the launch plan.","timestamp":"2026-06-10T13:59:00Z"}
{"sourceSpeakerLabel":"Speaker 2","text":"Agreed.\nI'll share the checklist first.","replyTo":[]}

SELF-CHECK BEFORE ANSWERING
- Every line parses as a standalone JSON object.
- Every line has non-empty "sourceSpeakerLabel" (or "speaker") and non-empty "text".
- No code fences, no array brackets, no comments anywhere in the output.
- Any "sourceMessageId" values are unique; any "timestamp" values are valid ISO 8601.

Here is the material to convert:
```

## Fix-it loop

When a canonical JSONL import fails server-side parsing (`SOURCE_IMPORT_PARSE_ERROR`), the Import UI
offers a "Copy fix-it prompt" button (`buildCanonicalFixItPrompt` in the same TypeScript module).
That prompt embeds the exact importer error messages (with line numbers) plus the field contract, so
the user can hand it back to their agent, get corrected JSONL, and re-import.
