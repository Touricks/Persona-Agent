import type {
  BrandedId,
  CanonicalTimelineMessage,
  EvidenceSpan,
  ProductRole,
  SpeakerBindingInput
} from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

export interface SegmentEvidenceSpansInput {
  workspaceId: BrandedId<"ws">;
  sourceDocumentId: BrandedId<"src">;
  messages: CanonicalTimelineMessage[];
  bindings: SpeakerBindingInput[];
}

export function segmentEvidenceSpans(input: SegmentEvidenceSpansInput): EvidenceSpan[] {
  const roleBySpeaker = new Map(input.bindings.map((binding) => [binding.sourceSpeakerLabel, binding.role]));

  return input.messages
    .map((message) => {
      const boundRole = roleBySpeaker.get(message.sourceSpeakerLabel);
      if (!boundRole || boundRole === "others") {
        return null;
      }
      return createEvidenceSpan(input.workspaceId, input.sourceDocumentId, message, boundRole);
    })
    .filter((span): span is EvidenceSpan => span !== null);
}

function createEvidenceSpan(
  workspaceId: BrandedId<"ws">,
  sourceDocumentId: BrandedId<"src">,
  message: CanonicalTimelineMessage,
  boundRole: ProductRole
): EvidenceSpan {
  return {
    id: createId("ev"),
    workspaceId,
    sourceDocumentId,
    timelineMessageIds: [message.id],
    sourceSpeakerLabel: message.sourceSpeakerLabel,
    boundRole,
    quote: message.sourceText,
    sourceStartOffset: message.sourceStartOffset,
    sourceEndOffset: message.sourceEndOffset,
    supportKind: "direct_expression",
    confidence: message.parseConfidence,
    createdAt: new Date().toISOString()
  };
}
