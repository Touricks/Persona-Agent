import { z } from "zod";

import { answerModeSchema, evidenceGapStatusSchema } from "./shared/statuses.js";
import { evidenceGapIdSchema, transferQuestionIdSchema, workspaceIdSchema } from "./shared/ids.js";

export const evidenceGapSchema = z
  .object({
    id: evidenceGapIdSchema,
    workspaceId: workspaceIdSchema,
    questionId: transferQuestionIdSchema,
    questionText: z.string().min(1),
    normalizedQuestion: z.string().min(1),
    answerMode: answerModeSchema.extract(["no_answer"]),
    status: evidenceGapStatusSchema,
    similarQuestionCount: z.number().int().positive(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict();

export const recordEvidenceGapInputSchema = evidenceGapSchema
  .pick({
    workspaceId: true,
    questionId: true,
    questionText: true,
    normalizedQuestion: true,
    answerMode: true,
    status: true
  })
  .strict();

export const listEvidenceGapsResponseSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    gaps: z.array(evidenceGapSchema)
  })
  .strict();

export type EvidenceGap = z.infer<typeof evidenceGapSchema>;
export type RecordEvidenceGapInput = z.infer<typeof recordEvidenceGapInputSchema>;
export type ListEvidenceGapsResponse = z.infer<typeof listEvidenceGapsResponseSchema>;
