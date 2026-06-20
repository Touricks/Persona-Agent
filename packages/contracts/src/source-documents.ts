import { z } from "zod";

import {
  jobIdSchema,
  sourceDocumentIdSchema,
  timelineMessageIdSchema,
  workspaceIdSchema
} from "./shared/ids.js";
import { sourceKindSchema, workflowStatusSchema } from "./shared/statuses.js";

export const uploadSourceDocumentRequestSchema = z
  .object({
    fileName: z.string().min(1).regex(/\.txt$/i, "Only .txt uploads are supported for P0"),
    sourceKind: sourceKindSchema,
    text: z.string().min(1)
  })
  .strict();

export const uploadSourceDocumentResponseSchema = z
  .object({
    sourceDocumentId: sourceDocumentIdSchema,
    workflowStatus: workflowStatusSchema.extract(["source_uploaded"]),
    normalizationJobId: jobIdSchema
  })
  .strict();

export const canonicalTimelineMessageSchema = z
  .object({
    id: timelineMessageIdSchema,
    sequenceIndex: z.number().int().nonnegative(),
    sourceSpeakerLabel: z.string().min(1),
    sourceText: z.string().min(1),
    timestamp: z.string().datetime().optional(),
    sourceStartOffset: z.number().int().nonnegative(),
    sourceEndOffset: z.number().int().nonnegative(),
    parseConfidence: z.number().min(0).max(1),
    parseWarnings: z.array(z.string()).default([])
  })
  .strict();

export const timelineReviewResponseSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    workflowStatus: workflowStatusSchema.extract(["timeline_ready"]),
    sourceSpeakers: z.array(z.string().min(1)),
    messages: z.array(canonicalTimelineMessageSchema),
    warnings: z.array(z.string())
  })
  .strict();

export type UploadSourceDocumentRequest = z.infer<typeof uploadSourceDocumentRequestSchema>;
export type UploadSourceDocumentResponse = z.infer<typeof uploadSourceDocumentResponseSchema>;
export type CanonicalTimelineMessage = z.infer<typeof canonicalTimelineMessageSchema>;
export type TimelineReviewResponse = z.infer<typeof timelineReviewResponseSchema>;
