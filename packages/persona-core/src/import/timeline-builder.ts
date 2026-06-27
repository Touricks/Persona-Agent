import { createHash } from "node:crypto";

import { canonicalTimelineMessageSchema, type CanonicalInputMessage, type CanonicalTimelineMessage } from "@persona-agent/contracts";
import type { FeishuParserWarning, FeishuSourceSpan } from "./feishu-parser.js";

export interface BuildCanonicalTimelineInput {
  sourceDocumentId: string;
  messages: CanonicalInputMessage[];
  spans?: FeishuSourceSpan[];
  warnings?: FeishuParserWarning[];
}

export function buildCanonicalTimeline(input: BuildCanonicalTimelineInput): CanonicalTimelineMessage[] {
  const spanByMessageId = new Map(input.spans?.map((span) => [span.messageId, span]));
  const warningMessageIds = new Set(input.warnings?.flatMap((warning) => (warning.messageId ? [warning.messageId] : [])));

  return input.messages.map((message, orderIndex) => {
    const span = spanByMessageId.get(message.message_id);
    return canonicalTimelineMessageSchema.parse({
      id: createStableTimelineMessageId(input.sourceDocumentId, message.message_id),
      sourceDocumentId: input.sourceDocumentId,
      sourceMessageId: message.message_id,
      orderIndex,
      timestamp: message.timestamp,
      sourceSpeakerLabel: message.speaker,
      text: message.text,
      replyTo: message.reply_to,
      sourceSpan: span
        ? {
            startOffset: span.startOffset,
            endOffset: span.endOffset,
            lineStart: span.lineStart,
            lineEnd: span.lineEnd
          }
        : {
            startOffset: orderIndex,
            endOffset: orderIndex
      },
      parserQuality: warningMessageIds.has(message.message_id) ? "warning" : "exact",
      messageType: "human_message"
    });
  });
}

function createStableTimelineMessageId(sourceDocumentId: string, sourceMessageId: string): string {
  const hash = createHash("sha256").update(`${sourceDocumentId}\n${sourceMessageId}`).digest("hex").slice(0, 16);
  return `msg_${hash}`;
}
