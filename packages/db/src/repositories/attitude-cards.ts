import type { AttitudeCard, BrandedId, CardReviewStatus, EvidenceSpan } from "@persona-agent/contracts";
import { RepositoryError } from "./errors.js";

export interface AttitudeCardRepository {
  saveEvidenceSpans(spans: EvidenceSpan[]): Promise<EvidenceSpan[]>;
  saveCards(cards: AttitudeCard[]): Promise<AttitudeCard[]>;
  listEvidenceSpans(workspaceId: BrandedId<"ws">): Promise<EvidenceSpan[]>;
  listCards(workspaceId: BrandedId<"ws">): Promise<AttitudeCard[]>;
  listUsableCards(workspaceId: BrandedId<"ws">): Promise<AttitudeCard[]>;
  updateReviewStatus(
    workspaceId: BrandedId<"ws">,
    cardId: BrandedId<"card">,
    reviewStatus: CardReviewStatus,
    userEditedClaim?: string | null
  ): Promise<AttitudeCard>;
}

export class InMemoryAttitudeCardRepository implements AttitudeCardRepository {
  private readonly evidenceSpans = new Map<BrandedId<"ws">, EvidenceSpan[]>();
  private readonly cards = new Map<BrandedId<"ws">, AttitudeCard[]>();

  async saveEvidenceSpans(spans: EvidenceSpan[]): Promise<EvidenceSpan[]> {
    for (const span of spans) {
      const existing = this.evidenceSpans.get(span.workspaceId) ?? [];
      this.evidenceSpans.set(span.workspaceId, [...existing.filter((item) => item.id !== span.id), span]);
    }
    return spans;
  }

  async saveCards(cards: AttitudeCard[]): Promise<AttitudeCard[]> {
    for (const card of cards) {
      const existing = this.cards.get(card.workspaceId) ?? [];
      this.cards.set(card.workspaceId, [...existing.filter((item) => item.id !== card.id), card]);
    }
    return cards;
  }

  async listEvidenceSpans(workspaceId: BrandedId<"ws">): Promise<EvidenceSpan[]> {
    return this.evidenceSpans.get(workspaceId) ?? [];
  }

  async listCards(workspaceId: BrandedId<"ws">): Promise<AttitudeCard[]> {
    return this.cards.get(workspaceId) ?? [];
  }

  async listUsableCards(workspaceId: BrandedId<"ws">): Promise<AttitudeCard[]> {
    return (this.cards.get(workspaceId) ?? []).filter(
      (card) => card.reviewStatus !== "disabled" && card.reviewStatus !== "deferred"
    );
  }

  async updateReviewStatus(
    workspaceId: BrandedId<"ws">,
    cardId: BrandedId<"card">,
    reviewStatus: CardReviewStatus,
    userEditedClaim?: string | null
  ): Promise<AttitudeCard> {
    const cards = this.cards.get(workspaceId) ?? [];
    const card = cards.find((item) => item.id === cardId);
    if (!card) {
      throw new RepositoryError("not_found", `Attitude card not found: ${cardId}`);
    }
    const updated: AttitudeCard = {
      ...card,
      reviewStatus,
      userEditedClaim: userEditedClaim ?? card.userEditedClaim,
      updatedAt: new Date().toISOString()
    };
    this.cards.set(
      workspaceId,
      cards.map((item) => (item.id === cardId ? updated : item))
    );
    return updated;
  }
}
