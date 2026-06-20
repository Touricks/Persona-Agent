import type { AttitudeCard, ReviewAttitudeCardRequest } from "@persona-agent/contracts";
import { DomainError } from "../domain-error.js";

export function applyCardReviewTransition(
  card: AttitudeCard,
  request: ReviewAttitudeCardRequest
): AttitudeCard {
  if (request.reviewStatus === "edited" && !request.userEditedClaim?.trim()) {
    throw new DomainError("invalid_request", "Edited cards require a userEditedClaim.");
  }
  return {
    ...card,
    reviewStatus: request.reviewStatus,
    userEditedClaim: request.reviewStatus === "edited" ? request.userEditedClaim : null,
    updatedAt: new Date().toISOString()
  };
}
