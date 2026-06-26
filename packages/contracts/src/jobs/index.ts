import { z } from "zod";

import {
  correctionGuidanceIdSchema,
  feedbackEventIdSchema,
  jobIdSchema,
  sourceDocumentIdSchema,
  transferQuestionIdSchema,
  workspaceIdSchema
} from "../shared/ids.js";

export const jobQueueNames = [
  "timeline-normalization",
  "attitude-card-extraction",
  "transfer-answer-generation",
  "memory-document-write"
] as const;

export const jobQueueNameSchema = z.enum(jobQueueNames);

export const normalizeTimelineJobPayloadSchema = z.object({
  jobId: jobIdSchema,
  workspaceId: workspaceIdSchema,
  sourceDocumentId: sourceDocumentIdSchema
});

export const extractAttitudeCardsJobPayloadSchema = z.object({
  jobId: jobIdSchema,
  workspaceId: workspaceIdSchema,
  bindingVersion: z.number().int().positive()
});

export const generateTransferAnswerJobPayloadSchema = z.object({
  jobId: jobIdSchema,
  workspaceId: workspaceIdSchema,
  questionId: transferQuestionIdSchema
});

export const memorySourceRecordRefSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("feedback_event"),
    id: feedbackEventIdSchema
  }),
  z.object({
    type: z.literal("correction_guidance"),
    id: correctionGuidanceIdSchema
  })
]);

export const writeMemoryDocumentJobPayloadSchema = z.object({
  jobId: jobIdSchema,
  workspaceId: workspaceIdSchema,
  trigger: z.enum([
    "feedback_submitted",
    "correction_revoked",
    "memory_entry_revoked",
    "binding_complete",
    "manual_rebuild"
  ]),
  version: z.literal(2).default(2),
  sourceRecordRefs: z.array(memorySourceRecordRefSchema)
});

export type JobQueueName = z.infer<typeof jobQueueNameSchema>;
export type NormalizeTimelineJobPayload = z.infer<typeof normalizeTimelineJobPayloadSchema>;
export type ExtractAttitudeCardsJobPayload = z.infer<typeof extractAttitudeCardsJobPayloadSchema>;
export type GenerateTransferAnswerJobPayload = z.infer<typeof generateTransferAnswerJobPayloadSchema>;
export type WriteMemoryDocumentJobPayload = z.infer<typeof writeMemoryDocumentJobPayloadSchema>;
