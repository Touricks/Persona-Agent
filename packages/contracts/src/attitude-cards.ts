import { z } from "zod";

import {
  attitudeCardIdSchema,
  evidenceSpanIdSchema,
  sourceDocumentIdSchema,
  timelineMessageIdSchema,
  workspaceIdSchema
} from "./shared/ids.js";
import { cardReviewStatusSchema, supportKindSchema, workflowStatusSchema, productRoleSchema } from "./shared/statuses.js";

export const attitudeCardCategories = [
  "stance",
  "value_preference",
  "tradeoff",
  "decision_style",
  "task_preference",
  "communication_preference"
] as const;

export const attitudeCardCategorySchema = z.enum(attitudeCardCategories);

export const evidenceSpanSchema = z
  .object({
    id: evidenceSpanIdSchema,
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    timelineMessageIds: z.array(timelineMessageIdSchema).min(1),
    sourceSpeakerLabel: z.string().min(1),
    boundRole: productRoleSchema,
    quote: z.string().min(1),
    sourceStartOffset: z.number().int().nonnegative(),
    sourceEndOffset: z.number().int().nonnegative(),
    supportKind: supportKindSchema,
    confidence: z.number().min(0).max(1),
    createdAt: z.string().datetime()
  })
  .strict();

export const attitudeCardSchema = z
  .object({
    id: attitudeCardIdSchema,
    workspaceId: workspaceIdSchema,
    title: z.string().min(1),
    claim: z.string().min(1),
    category: attitudeCardCategorySchema,
    supportKind: supportKindSchema,
    evidenceSpanIds: z.array(evidenceSpanIdSchema).min(1),
    confidence: z.number().min(0).max(1),
    reviewStatus: cardReviewStatusSchema,
    userEditedClaim: z.string().nullable().default(null),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict();

export const listAttitudeCardsResponseSchema = z
  .object({
    workflowStatus: workflowStatusSchema.extract(["cards_review_required", "answer_ready"]),
    cards: z.array(attitudeCardSchema)
  })
  .strict();

export const reviewAttitudeCardRequestSchema = z
  .object({
    reviewStatus: cardReviewStatusSchema,
    userEditedClaim: z.string().nullable().default(null)
  })
  .strict();

export const reviewAttitudeCardResponseSchema = z
  .object({
    cardId: attitudeCardIdSchema,
    reviewStatus: cardReviewStatusSchema,
    workflowStatus: workflowStatusSchema.extract(["cards_review_required", "answer_ready"])
  })
  .strict();

export type AttitudeCardCategory = z.infer<typeof attitudeCardCategorySchema>;
export type EvidenceSpan = z.infer<typeof evidenceSpanSchema>;
export type AttitudeCard = z.infer<typeof attitudeCardSchema>;
export type ListAttitudeCardsResponse = z.infer<typeof listAttitudeCardsResponseSchema>;
export type ReviewAttitudeCardRequest = z.infer<typeof reviewAttitudeCardRequestSchema>;
