import type { BrandedId, ListAttitudeCardsResponse, ReviewAttitudeCardRequest } from "@persona-agent/contracts";
import {
  attitudeCardIdSchema,
  listAttitudeCardsResponseSchema,
  reviewAttitudeCardResponseSchema,
  workspaceIdSchema
} from "@persona-agent/contracts";
import { InMemoryAttitudeCardRepository, RepositoryError, type AttitudeCardRepository } from "@persona-agent/db";
import { applyCardReviewTransition } from "@persona-agent/persona-core";

import { WorkspaceServiceError } from "../workspaces/service.js";

export interface AttitudeCardService {
  list(workspaceId: string): Promise<ListAttitudeCardsResponse>;
  review(workspaceId: string, cardId: string, request: ReviewAttitudeCardRequest): Promise<unknown>;
}

export interface AttitudeCardServiceOptions {
  attitudeCards?: AttitudeCardRepository;
}

export function createAttitudeCardService(options: AttitudeCardServiceOptions = {}): AttitudeCardService {
  const attitudeCards = options.attitudeCards ?? new InMemoryAttitudeCardRepository();

  return {
    async list(workspaceId: string) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const cards = await attitudeCards.listCards(parsedWorkspaceId);
      return listAttitudeCardsResponseSchema.parse({
        workflowStatus: cards.some((card) => card.reviewStatus === "accepted" || card.reviewStatus === "edited")
          ? "answer_ready"
          : "cards_review_required",
        cards
      });
    },

    async review(workspaceId: string, cardId: string, request: ReviewAttitudeCardRequest) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const parsedCardId = parseCardId(cardId);
      const cards = await attitudeCards.listCards(parsedWorkspaceId);
      const card = cards.find((item) => item.id === parsedCardId);
      if (!card) {
        throw new WorkspaceServiceError("not_found", `Attitude card not found: ${cardId}`, 404, "revise_input");
      }
      const transitioned = applyCardReviewTransition(card, request);
      const updated = await mapRepositoryError(() =>
        attitudeCards.updateReviewStatus(
          parsedWorkspaceId,
          parsedCardId,
          transitioned.reviewStatus,
          transitioned.userEditedClaim
        )
      );
      return reviewAttitudeCardResponseSchema.parse({
        cardId: updated.id,
        reviewStatus: updated.reviewStatus,
        workflowStatus: updated.reviewStatus === "accepted" || updated.reviewStatus === "edited" ? "answer_ready" : "cards_review_required"
      });
    }
  };
}

function parseWorkspaceId(workspaceId: string): BrandedId<"ws"> {
  const parsed = workspaceIdSchema.safeParse(workspaceId);
  if (!parsed.success) {
    throw new WorkspaceServiceError("invalid_request", "Workspace id must be a ws_ prefixed id.", 400, "revise_input");
  }
  return parsed.data;
}

function parseCardId(cardId: string): BrandedId<"card"> {
  const parsed = attitudeCardIdSchema.safeParse(cardId);
  if (!parsed.success) {
    throw new WorkspaceServiceError("invalid_request", "Card id must be a card_ prefixed id.", 400, "revise_input");
  }
  return parsed.data;
}

async function mapRepositoryError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof RepositoryError) {
      throw new WorkspaceServiceError(error.code === "not_found" ? "not_found" : "internal_error", error.message, 404, "revise_input");
    }
    throw error;
  }
}
