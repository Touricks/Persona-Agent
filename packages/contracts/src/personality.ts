import { z } from "zod";

import {
  evidenceSpanIdSchema,
  personalityExtractionRunIdSchema,
  personalitySignalIdSchema,
  workspaceIdSchema
} from "./shared/ids.js";
import { productRoleSchema } from "./shared/statuses.js";
import { personalityExtractionRunStatusSchema } from "./shared/statuses.js";

const personalityOrientationSnapshotSchema = z
  .object({
    selfOrientation: z.string().optional(),
    targetOrientation: z.string().optional(),
    orientationNotes: z.string().optional(),
    assumptionLabel: z.literal("user_provided_assumption"),
    evidenceOverrideAllowed: z.literal(false)
  })
  .strict();

export const personalityDimensionSets = [
  "mbti_only",
  "ocean_only",
  "combined_mbti_ocean",
  "ocean_primary_mbti_secondary",
  "mbti_primary_ocean_secondary"
] as const;

export const personalitySignalDimensions = [
  "MBTI_EI",
  "MBTI_SN",
  "MBTI_TF",
  "MBTI_JP",
  "OCEAN_openness",
  "OCEAN_conscientiousness",
  "OCEAN_extraversion",
  "OCEAN_agreeableness",
  "OCEAN_neuroticism"
] as const;

export const personalityDimensionSetSchema = z.enum(personalityDimensionSets);
export const personalitySignalDimensionSchema = z.enum(personalitySignalDimensions);

export const personalitySignalSourceSchema = z.enum(["llm_extracted", "fixture_expected", "manual_review"]);

export const personalitySignalSchema = z
  .object({
    id: personalitySignalIdSchema,
    workspaceId: workspaceIdSchema,
    runId: personalityExtractionRunIdSchema,
    dimension: personalitySignalDimensionSchema,
    observedDirection: z.string().min(1),
    subjectRole: productRoleSchema,
    evidenceSpanIds: z.array(evidenceSpanIdSchema).min(1),
    confidence: z.number().min(0).max(1),
    counterEvidenceSpanIds: z.array(evidenceSpanIdSchema).default([]),
    source: personalitySignalSourceSchema,
    createdAt: z.string().datetime()
  })
  .strict();

export const personalitySignalInputSchema = personalitySignalSchema.omit({
  id: true,
  runId: true,
  createdAt: true
});

export const personalityExtractionRunSchema = z
  .object({
    id: personalityExtractionRunIdSchema,
    workspaceId: workspaceIdSchema,
    dimensionSet: personalityDimensionSetSchema,
    orientationSnapshot: personalityOrientationSnapshotSchema,
    signalIds: z.array(personalitySignalIdSchema),
    providerTraceRef: z.string().nullable().default(null),
    status: personalityExtractionRunStatusSchema,
    failureReason: z.string().nullable().default(null),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict();

export const createPersonalityExtractionRunInputSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    dimensionSet: personalityDimensionSetSchema,
    orientationSnapshot: personalityOrientationSnapshotSchema,
    providerTraceRef: z.string().nullable().default(null)
  })
  .strict();

export const personalityExtractionResponseSchema = z
  .object({
    run: personalityExtractionRunSchema,
    signals: z.array(personalitySignalSchema)
  })
  .strict();

export type PersonalityDimensionSet = z.infer<typeof personalityDimensionSetSchema>;
export type PersonalitySignalDimension = z.infer<typeof personalitySignalDimensionSchema>;
export type PersonalitySignal = z.infer<typeof personalitySignalSchema>;
export type PersonalitySignalInput = z.infer<typeof personalitySignalInputSchema>;
export type PersonalityExtractionRun = z.infer<typeof personalityExtractionRunSchema>;
export type CreatePersonalityExtractionRunInput = z.infer<typeof createPersonalityExtractionRunInputSchema>;
export type PersonalityExtractionResponse = z.infer<typeof personalityExtractionResponseSchema>;
