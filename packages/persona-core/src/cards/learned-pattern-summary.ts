import type { AttitudeCard, EvidenceSpan, LearnedPatternSummary } from "@persona-agent/contracts";
import { learnedPatternSummarySchema } from "@persona-agent/contracts";

export interface BuildLearnedPatternSummaryInput {
  workspaceId: AttitudeCard["workspaceId"];
  cards: AttitudeCard[];
  evidenceSpans: EvidenceSpan[];
}

export function buildLearnedPatternSummary(input: BuildLearnedPatternSummaryInput): LearnedPatternSummary {
  const usableCards = input.cards.filter((card) => card.reviewStatus !== "disabled" && card.reviewStatus !== "deferred");
  const disabledCardCount = input.cards.filter((card) => card.reviewStatus === "disabled").length;

  return learnedPatternSummarySchema.parse({
    workspaceId: input.workspaceId,
    workflowStatus: usableCards.some((card) => card.reviewStatus === "accepted" || card.reviewStatus === "edited")
      ? "answer_ready"
      : "cards_review_required",
    summary: `${usableCards.length} usable learned pattern${usableCards.length === 1 ? " is" : "s are"} available.`,
    usableCardCount: usableCards.length,
    disabledCardCount,
    patterns: usableCards.map((card) => ({
      id: card.id,
      title: card.title,
      claim: card.userEditedClaim ?? card.claim,
      category: card.category,
      supportKind: card.supportKind,
      evidenceSpanIds: card.evidenceSpanIds,
      confidence: card.confidence,
      reviewStatus: card.reviewStatus
    })),
    evidenceSpans: input.evidenceSpans
  });
}
