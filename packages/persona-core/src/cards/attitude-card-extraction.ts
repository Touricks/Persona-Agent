import type { AttitudeCard, BrandedId, EvidenceSpan } from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

export interface ExtractAttitudeCardsInput {
  workspaceId: BrandedId<"ws">;
  evidenceSpans: EvidenceSpan[];
}

export function extractAttitudeCards(input: ExtractAttitudeCardsInput): AttitudeCard[] {
  return input.evidenceSpans
    .filter((span) => span.boundRole === "ideal_role")
    .slice(0, 6)
    .map((span) => {
      const now = new Date().toISOString();
      const evidenceFirst = /证据|evidence|source|引用/i.test(span.quote);
      return {
        id: createId("card"),
        workspaceId: input.workspaceId,
        title: evidenceFirst ? "Prioritizes evidence before advice" : "Grounds guidance in observed context",
        claim: evidenceFirst
          ? "The target speaker tends to ask for concrete evidence before giving guidance."
          : `The target speaker shows a reusable judgment pattern: ${span.quote}`,
        category: evidenceFirst ? "decision_style" : "communication_preference",
        supportKind: span.supportKind,
        evidenceSpanIds: [span.id],
        confidence: Math.min(0.95, Math.max(0.55, span.confidence)),
        reviewStatus: "proposed",
        userEditedClaim: null,
        createdAt: now,
        updatedAt: now
      } satisfies AttitudeCard;
    });
}
