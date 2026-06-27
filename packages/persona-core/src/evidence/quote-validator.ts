import { createHash } from "node:crypto";

import {
  evidenceRefSchema,
  type CandidateEvidenceItem,
  type CanonicalTimelineMessage,
  type EvidenceRef,
  type EvidenceWindow
} from "@persona-agent/contracts";

export type QuoteValidationRejectionReason = "missing_message" | "outside_window" | "quote_mismatch";

export type QuoteValidationResult =
  | { ok: true; evidenceRef: EvidenceRef }
  | { ok: false; reason: QuoteValidationRejectionReason };

export interface ValidateQuoteEvidenceInput {
  workspaceId: string;
  sourceDocumentId: string;
  evidenceWindow: EvidenceWindow;
  timeline: CanonicalTimelineMessage[];
  pointer: CandidateEvidenceItem;
  createdAt: string;
}

export function validateQuoteEvidence(input: ValidateQuoteEvidenceInput): QuoteValidationResult {
  const message = input.timeline.find((item) => item.id === input.pointer.messageId);
  if (!message) {
    return { ok: false, reason: "missing_message" };
  }

  if (!input.evidenceWindow.messageIds.includes(input.pointer.messageId)) {
    return { ok: false, reason: "outside_window" };
  }

  const quoteStartInMessage = message.text.indexOf(input.pointer.quote);
  if (quoteStartInMessage < 0) {
    return { ok: false, reason: "quote_mismatch" };
  }

  const startOffset = message.sourceSpan.startOffset + quoteStartInMessage;
  const endOffset = startOffset + input.pointer.quote.length;
  const dedupeKey = createDedupeKey(
    input.sourceDocumentId,
    message.id,
    String(startOffset),
    String(endOffset),
    input.pointer.quote
  );

  return {
    ok: true,
    evidenceRef: evidenceRefSchema.parse({
      id: `evref_${stableHash(dedupeKey)}`,
      workspaceId: input.workspaceId,
      sourceDocumentId: input.sourceDocumentId,
      evidenceWindowId: input.evidenceWindow.id,
      canonicalMessageId: message.id,
      sourceMessageId: message.sourceMessageId,
      speakerPersonId: resolveSpeakerPersonId(input.evidenceWindow, message),
      timestamp: message.timestamp,
      quote: input.pointer.quote,
      sourceSpan: {
        startOffset,
        endOffset,
        lineStart: message.sourceSpan.lineStart,
        lineEnd: message.sourceSpan.lineEnd
      },
      quoteMatchStatus: "exact",
      dedupeKey,
      createdAt: input.createdAt
    })
  };
}

function resolveSpeakerPersonId(
  evidenceWindow: EvidenceWindow,
  message: CanonicalTimelineMessage
): string | undefined {
  if (evidenceWindow.unresolvedSpeakerLabels.includes(message.sourceSpeakerLabel)) {
    return undefined;
  }
  if (evidenceWindow.participantPersonIds.length === 1) {
    return evidenceWindow.participantPersonIds[0];
  }
  return undefined;
}

function createDedupeKey(...parts: string[]): string {
  return `evdedupe_${stableHash(...parts)}`;
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
