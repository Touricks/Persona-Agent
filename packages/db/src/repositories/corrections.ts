import type { BrandedId, CorrectionGuidance, CreateFeedbackRequest, FeedbackEvent } from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

import { RepositoryError } from "./errors.js";

export interface CorrectionGuidanceRepository {
  createFeedbackWithGuidance(
    workspaceId: BrandedId<"ws">,
    answerId: BrandedId<"ans">,
    request: CreateFeedbackRequest,
    guidance: Pick<CorrectionGuidance, "correctionKind" | "structuredGuidance">
  ): Promise<{ feedback: FeedbackEvent; correction: CorrectionGuidance }>;
  list(workspaceId: BrandedId<"ws">): Promise<CorrectionGuidance[]>;
  listActive(workspaceId: BrandedId<"ws">): Promise<CorrectionGuidance[]>;
  revoke(workspaceId: BrandedId<"ws">, correctionId: BrandedId<"corr">): Promise<CorrectionGuidance>;
}

export class InMemoryCorrectionGuidanceRepository implements CorrectionGuidanceRepository {
  private readonly feedbackEvents = new Map<BrandedId<"ws">, FeedbackEvent[]>();
  private readonly corrections = new Map<BrandedId<"ws">, CorrectionGuidance[]>();

  async createFeedbackWithGuidance(
    workspaceId: BrandedId<"ws">,
    answerId: BrandedId<"ans">,
    request: CreateFeedbackRequest,
    guidance: Pick<CorrectionGuidance, "correctionKind" | "structuredGuidance">
  ): Promise<{ feedback: FeedbackEvent; correction: CorrectionGuidance }> {
    const now = new Date().toISOString();
    const feedback: FeedbackEvent = {
      id: createId("fb"),
      workspaceId,
      answerId,
      feedbackType: request.feedbackType,
      userDetails: request.userDetails,
      answerContextSnapshot: request.answerContextSnapshot,
      usedCardIds: request.answerContextSnapshot.usedCardIds,
      citedEvidenceSpanIds: request.answerContextSnapshot.citedEvidenceSpanIds,
      createdAt: now
    };
    const correction: CorrectionGuidance = {
      id: createId("corr"),
      workspaceId,
      answerId,
      feedbackEventId: feedback.id,
      correctionKind: guidance.correctionKind,
      userNote: request.userDetails,
      structuredGuidance: guidance.structuredGuidance,
      status: "active",
      createdAt: now,
      updatedAt: now
    };
    this.feedbackEvents.set(workspaceId, [...(this.feedbackEvents.get(workspaceId) ?? []), feedback]);
    this.corrections.set(workspaceId, [...(this.corrections.get(workspaceId) ?? []), correction]);
    return { feedback, correction };
  }

  async list(workspaceId: BrandedId<"ws">): Promise<CorrectionGuidance[]> {
    return this.corrections.get(workspaceId) ?? [];
  }

  async listActive(workspaceId: BrandedId<"ws">): Promise<CorrectionGuidance[]> {
    return (this.corrections.get(workspaceId) ?? []).filter((correction) => correction.status === "active");
  }

  async revoke(workspaceId: BrandedId<"ws">, correctionId: BrandedId<"corr">): Promise<CorrectionGuidance> {
    const corrections = this.corrections.get(workspaceId) ?? [];
    const correction = corrections.find((item) => item.id === correctionId);
    if (!correction) {
      throw new RepositoryError("not_found", `Correction guidance not found: ${correctionId}`);
    }
    const updated: CorrectionGuidance = { ...correction, status: "revoked", updatedAt: new Date().toISOString() };
    this.corrections.set(
      workspaceId,
      corrections.map((item) => (item.id === correctionId ? updated : item))
    );
    return updated;
  }
}
