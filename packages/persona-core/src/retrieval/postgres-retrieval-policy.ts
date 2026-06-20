import type { AttitudeCard, EvidenceSpan } from "@persona-agent/contracts";

export interface RetrievalInput {
  questionText: string;
  cards: AttitudeCard[];
  evidenceSpans: EvidenceSpan[];
}

export interface RetrievalResult {
  questionText: string;
  cards: AttitudeCard[];
  evidenceSpans: EvidenceSpan[];
}

export function retrieveUsableEvidence(input: RetrievalInput): RetrievalResult {
  const usableCards = input.cards.filter((card) => card.reviewStatus !== "disabled" && card.reviewStatus !== "deferred");
  const citedSpanIds = new Set(usableCards.flatMap((card) => card.evidenceSpanIds));
  return {
    questionText: input.questionText,
    cards: usableCards,
    evidenceSpans: input.evidenceSpans.filter((span) => citedSpanIds.has(span.id))
  };
}
