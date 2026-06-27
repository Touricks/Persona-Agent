import { z } from "zod";

import {
  messageIdSchema,
  personaRepositoryCommitIdSchema,
  sourceDocumentIdSchema,
  workspaceIdSchema
} from "../shared/ids.js";
import {
  messageTypeSchema,
  parserQualitySchema,
  sourceImportFormatSchema,
  sourceMergeStatusSchema,
  sourceParseStatusSchema
} from "../shared/statuses.js";

export const isoDateTimeStringSchema = z.string().datetime({ offset: true });
export type ISODateTimeString = z.infer<typeof isoDateTimeStringSchema>;

export const sourceDocumentSchema = z
  .object({
    id: sourceDocumentIdSchema,
    workspaceId: workspaceIdSchema,
    filename: z.string().min(1).optional(),
    importFormat: sourceImportFormatSchema,
    rawTextHash: z.string().min(1),
    createdAt: isoDateTimeStringSchema,
    language: z.string().min(1).optional(),
    parseStatus: sourceParseStatusSchema,
    mergeStatus: sourceMergeStatusSchema,
    mergedCommitId: personaRepositoryCommitIdSchema.optional()
  })
  .strict();

export const canonicalInputMessageSchema = z
  .object({
    message_id: z.string().min(1),
    timestamp: isoDateTimeStringSchema,
    speaker: z.string().min(1),
    text: z.string(),
    reply_to: z.array(z.string().min(1))
  })
  .strict();

export const sourceSpanSchema = z
  .object({
    startOffset: z.number().int().nonnegative(),
    endOffset: z.number().int().nonnegative(),
    lineStart: z.number().int().positive().optional(),
    lineEnd: z.number().int().positive().optional()
  })
  .strict()
  .refine((value) => value.endOffset >= value.startOffset, {
    message: "endOffset must be greater than or equal to startOffset",
    path: ["endOffset"]
  });

export const canonicalTimelineMessageSchema = z
  .object({
    id: messageIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    sourceMessageId: z.string().min(1),
    orderIndex: z.number().int().nonnegative(),
    timestamp: isoDateTimeStringSchema,
    sourceSpeakerLabel: z.string().min(1),
    text: z.string(),
    replyTo: z.array(z.string().min(1)),
    sourceSpan: sourceSpanSchema,
    parserQuality: parserQualitySchema.optional(),
    threadId: z.string().min(1).optional(),
    messageType: messageTypeSchema
  })
  .strict();

export type SourceDocument = z.infer<typeof sourceDocumentSchema>;
export type CanonicalInputMessage = z.infer<typeof canonicalInputMessageSchema>;
export type SourceSpan = z.infer<typeof sourceSpanSchema>;
export type CanonicalTimelineMessage = z.infer<typeof canonicalTimelineMessageSchema>;
