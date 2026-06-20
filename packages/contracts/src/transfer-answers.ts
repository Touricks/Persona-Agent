import { z } from "zod";

import {
  attitudeCardIdSchema,
  evidenceSpanIdSchema,
  jobIdSchema,
  transferAnswerIdSchema,
  transferQuestionIdSchema,
  workspaceIdSchema
} from "./shared/ids.js";
import { answerModeSchema, workflowStatusSchema } from "./shared/statuses.js";

export const askTransferQuestionRequestSchema = z
  .object({
    questionText: z.string().min(1)
  })
  .strict();

export const askTransferQuestionResponseSchema = z
  .object({
    questionId: transferQuestionIdSchema,
    workflowStatus: workflowStatusSchema.extract(["answer_generating"]),
    answerJobId: jobIdSchema
  })
  .strict();

export const transferQuestionSchema = z
  .object({
    id: transferQuestionIdSchema,
    workspaceId: workspaceIdSchema,
    questionText: z.string().min(1),
    answerStatus: workflowStatusSchema.extract(["answer_generating", "answer_complete", "evidence_gap_recorded"]),
    createdAt: z.string().datetime()
  })
  .strict();

export const transferAnswerSchema = z
  .object({
    id: transferAnswerIdSchema,
    workspaceId: workspaceIdSchema,
    questionId: transferQuestionIdSchema,
    answerMode: answerModeSchema,
    summary: z.string().min(1),
    directEvidence: z.array(z.string()).default([]),
    appliedGuidance: z.array(z.string()).default([]),
    boundaries: z.array(z.string()).default([]),
    usedCardIds: z.array(attitudeCardIdSchema),
    citedEvidenceSpanIds: z.array(evidenceSpanIdSchema),
    providerTraceRef: z.string().nullable().default(null),
    createdAt: z.string().datetime()
  })
  .strict();

export const getTransferAnswerResponseSchema = transferAnswerSchema.extend({
  workflowStatus: workflowStatusSchema.extract(["answer_complete", "evidence_gap_recorded"])
});

export type AskTransferQuestionRequest = z.infer<typeof askTransferQuestionRequestSchema>;
export type AskTransferQuestionResponse = z.infer<typeof askTransferQuestionResponseSchema>;
export type TransferQuestion = z.infer<typeof transferQuestionSchema>;
export type TransferAnswer = z.infer<typeof transferAnswerSchema>;
export type GetTransferAnswerResponse = z.infer<typeof getTransferAnswerResponseSchema>;
