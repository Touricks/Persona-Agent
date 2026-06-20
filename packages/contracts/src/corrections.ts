import { z } from "zod";

import {
  attitudeCardIdSchema,
  correctionGuidanceIdSchema,
  evidenceSpanIdSchema,
  feedbackEventIdSchema,
  transferAnswerIdSchema,
  workspaceIdSchema
} from "./shared/ids.js";
import { correctionKindSchema, correctionStatusSchema, feedbackTypeSchema, workflowStatusSchema } from "./shared/statuses.js";

export const answerContextSnapshotSchema = z
  .object({
    summary: z.string().min(1),
    answerMode: z.string().min(1),
    boundaries: z.array(z.string()),
    usedCardIds: z.array(attitudeCardIdSchema),
    citedEvidenceSpanIds: z.array(evidenceSpanIdSchema)
  })
  .strict();

export const feedbackEventSchema = z
  .object({
    id: feedbackEventIdSchema,
    workspaceId: workspaceIdSchema,
    answerId: transferAnswerIdSchema,
    feedbackType: feedbackTypeSchema,
    userDetails: z.string().default(""),
    answerContextSnapshot: answerContextSnapshotSchema,
    usedCardIds: z.array(attitudeCardIdSchema),
    citedEvidenceSpanIds: z.array(evidenceSpanIdSchema),
    createdAt: z.string().datetime()
  })
  .strict();

export const correctionGuidanceSchema = z
  .object({
    id: correctionGuidanceIdSchema,
    workspaceId: workspaceIdSchema,
    answerId: transferAnswerIdSchema,
    feedbackEventId: feedbackEventIdSchema,
    correctionKind: correctionKindSchema,
    userNote: z.string().default(""),
    structuredGuidance: z.string().min(1),
    status: correctionStatusSchema,
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict();

export const createFeedbackRequestSchema = z
  .object({
    feedbackType: feedbackTypeSchema,
    userDetails: z.string().default(""),
    answerContextSnapshot: answerContextSnapshotSchema
  })
  .strict();

export const createFeedbackResponseSchema = z
  .object({
    feedbackEventId: feedbackEventIdSchema,
    correctionGuidanceId: correctionGuidanceIdSchema,
    workflowStatus: workflowStatusSchema.extract(["correction_available"])
  })
  .strict();

export const listCorrectionGuidanceResponseSchema = z
  .object({
    corrections: z.array(correctionGuidanceSchema)
  })
  .strict();

export type AnswerContextSnapshot = z.infer<typeof answerContextSnapshotSchema>;
export type FeedbackEvent = z.infer<typeof feedbackEventSchema>;
export type CorrectionGuidance = z.infer<typeof correctionGuidanceSchema>;
export type CreateFeedbackRequest = z.infer<typeof createFeedbackRequestSchema>;
