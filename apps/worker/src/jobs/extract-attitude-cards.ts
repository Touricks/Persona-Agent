import type {
  AttitudeCardRepository,
  SourceDocumentRepository,
  SpeakerBindingRepository
} from "@persona-agent/db";
import { extractAttitudeCardsJobPayloadSchema } from "@persona-agent/contracts";
import { extractAttitudeCards, segmentEvidenceSpans } from "@persona-agent/persona-core";

export interface ExtractAttitudeCardsJobDependencies {
  attitudeCards: AttitudeCardRepository;
  sourceDocuments: SourceDocumentRepository;
  speakerBindings: SpeakerBindingRepository;
}

export interface ExtractAttitudeCardsJobOutput {
  workspaceId: string;
  status: "cards_review_required";
  proposedCardIds: string[];
  evidenceSpanIds: string[];
}

export async function runExtractAttitudeCardsJob(
  payload: unknown,
  dependencies: ExtractAttitudeCardsJobDependencies
): Promise<ExtractAttitudeCardsJobOutput> {
  const parsed = extractAttitudeCardsJobPayloadSchema.parse(payload);
  const timeline = await dependencies.sourceDocuments.getTimelineForWorkspace(parsed.workspaceId);
  const bindings = await dependencies.speakerBindings.listForWorkspace(parsed.workspaceId);
  const evidenceSpans = segmentEvidenceSpans({
    workspaceId: parsed.workspaceId,
    sourceDocumentId: timeline.sourceDocument.id,
    messages: timeline.messages,
    bindings
  });
  const cards = extractAttitudeCards({
    workspaceId: parsed.workspaceId,
    evidenceSpans
  });

  await dependencies.attitudeCards.saveEvidenceSpans(evidenceSpans);
  await dependencies.attitudeCards.saveCards(cards);

  return {
    workspaceId: parsed.workspaceId,
    status: "cards_review_required",
    proposedCardIds: cards.map((card) => card.id),
    evidenceSpanIds: evidenceSpans.map((span) => span.id)
  };
}
