import { z } from "zod";

import { speakerPersonBindingSchema } from "./identity.js";
import { apiSuccessResponseSchema } from "./api.js";
import { sourceDocumentSchema, canonicalTimelineMessageSchema, canonicalInputMessageSchema } from "./source.js";

export const sourceImportRequestSchema = z
  .object({
    importFormat: z.enum(["feishu_txt", "jsonl"]),
    rawText: z.string().min(1),
    filename: z.string().min(1).optional(),
    language: z.string().min(1).optional()
  })
  .strict();

export const importQualitySpeakerSummarySchema = z
  .object({
    sourceSpeakerLabel: z.string().min(1),
    messageCount: z.number().int().nonnegative()
  })
  .strict();

export const importQualityReportSchema = z
  .object({
    messageCount: z.number().int().nonnegative(),
    speakerCount: z.number().int().nonnegative(),
    speakers: z.array(importQualitySpeakerSummarySchema),
    warningCount: z.number().int().nonnegative(),
    unresolvedReplyCount: z.number().int().nonnegative(),
    invalidLineCount: z.number().int().nonnegative(),
    duplicateMessageIds: z.array(z.string().min(1)),
    outOfOrderCount: z.number().int().nonnegative(),
    status: z.enum(["parsed", "warning", "failed"])
  })
  .strict();

export const sourceImportResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      sourceDocument: sourceDocumentSchema,
      canonicalMessages: z.array(canonicalInputMessageSchema),
      timelineMessages: z.array(canonicalTimelineMessageSchema),
      importQuality: importQualityReportSchema,
      speakerBindings: z.array(speakerPersonBindingSchema)
    })
    .strict()
});

export type SourceImportRequest = z.infer<typeof sourceImportRequestSchema>;
export type ImportQualitySpeakerSummary = z.infer<typeof importQualitySpeakerSummarySchema>;
export type ImportQualityReportContract = z.infer<typeof importQualityReportSchema>;
export type SourceImportResponse = z.infer<typeof sourceImportResponseSchema>;
