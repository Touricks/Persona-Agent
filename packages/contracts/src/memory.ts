import { z } from "zod";

import {
  memoryDocumentIdSchema,
  memoryDocumentVersionIdSchema,
  memoryEntryIdSchema,
  memoryPatchApplicationIdSchema,
  workspaceIdSchema
} from "./shared/ids.js";
import {
  memoryDocumentStatusSchema,
  memoryEntryKindSchema,
  memoryEntryStatusSchema,
  memoryPatchValidationStatusSchema,
  workflowStatusSchema
} from "./shared/statuses.js";
import { personalityExtractionResponseSchema, personalitySignalInputSchema } from "./personality.js";

export const memorySourceRefSchema = z.object({
  type: z.enum(["correction_guidance", "attitude_card", "evidence_gap", "feedback_event"]),
  id: z.string().min(1)
});

export const memoryEntrySchema = z
  .object({
    id: memoryEntryIdSchema,
    workspaceId: workspaceIdSchema,
    kind: memoryEntryKindSchema,
    status: memoryEntryStatusSchema,
    content: z.string().min(1),
    sourceRefs: z.array(memorySourceRefSchema).min(1),
    confidence: z.number().min(0).max(1),
    embeddingText: z.string().min(1),
    graphHints: z.array(z.string()).default([]),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict();

export const memoryDocumentSchema = z
  .object({
    id: memoryDocumentIdSchema,
    workspaceId: workspaceIdSchema,
    currentVersionId: memoryDocumentVersionIdSchema.nullable(),
    status: memoryDocumentStatusSchema,
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict();

export const memoryDocumentVersionSchema = z
  .object({
    id: memoryDocumentVersionIdSchema,
    workspaceId: workspaceIdSchema,
    memoryDocumentId: memoryDocumentIdSchema,
    renderedMarkdown: z.string().min(1),
    entryIds: z.array(memoryEntryIdSchema),
    createdAt: z.string().datetime()
  })
  .strict();

export const memoryPatchSchema = z.object({
  entries: z.array(memoryEntrySchema.omit({ id: true, createdAt: true, updatedAt: true }))
});

export const personalityMemoryExtractionOutputSchema = z
  .object({
    signals: z.array(personalitySignalInputSchema),
    memoryPatch: memoryPatchSchema
  })
  .strict();

export const memoryPatchApplicationSchema = z
  .object({
    id: memoryPatchApplicationIdSchema,
    workspaceId: workspaceIdSchema,
    status: memoryPatchValidationStatusSchema,
    reason: z.string().nullable().default(null),
    createdEntryIds: z.array(memoryEntryIdSchema),
    createdAt: z.string().datetime()
  })
  .strict();

export const memoryDocumentResponseSchema = z
  .object({
    workflowStatus: workflowStatusSchema.extract(["memory_ready", "memory_failed"]),
    document: memoryDocumentSchema,
    version: memoryDocumentVersionSchema.nullable(),
    entries: z.array(memoryEntrySchema),
    personalityExtraction: personalityExtractionResponseSchema.optional(),
    indexerMode: z.literal("noop")
  })
  .strict();

export type MemoryEntry = z.infer<typeof memoryEntrySchema>;
export type MemoryDocument = z.infer<typeof memoryDocumentSchema>;
export type MemoryDocumentVersion = z.infer<typeof memoryDocumentVersionSchema>;
export type MemoryPatch = z.infer<typeof memoryPatchSchema>;
export type PersonalityMemoryExtractionOutput = z.infer<typeof personalityMemoryExtractionOutputSchema>;
export type MemoryPatchApplication = z.infer<typeof memoryPatchApplicationSchema>;
export type MemoryDocumentResponse = z.infer<typeof memoryDocumentResponseSchema>;
