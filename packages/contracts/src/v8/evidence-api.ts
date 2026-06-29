import { z } from "zod";

import { evidenceWindowIdSchema, personIdSchema, sourceDocumentIdSchema } from "../shared/ids.js";
import { apiSuccessResponseSchema } from "./api.js";
import {
  candidateObservationSchema,
  evidenceRefSchema,
  evidenceWindowSchema,
  observationRecordSchema,
  personaDomainSchema,
  personaPatternKeySchema
} from "./evidence.js";
import { speakerPersonBindingSchema } from "./identity.js";
import { canonicalTimelineMessageSchema } from "./source.js";
import {
  coreWindowOutputSchema,
  decisionWindowOutputSchema,
  dialogueWindowOutputSchema,
  providerFailureStateSchema,
  providerTraceAuditStatusSchema,
  providerTraceParseStatusSchema,
  providerTraceRuntimeStatusSchema,
  relationshipWindowOutputSchema,
  topicWindowOutputSchema
} from "./provider.js";

export const evidenceWindowBuildPolicySchema = z
  .object({
    version: z.string().min(1),
    maxMessages: z.number().int().positive(),
    overlapMessages: z.number().int().nonnegative(),
    maxTimeGapMinutes: z.number().nonnegative()
  })
  .strict()
  .refine((policy) => policy.overlapMessages < policy.maxMessages, {
    message: "overlapMessages must be smaller than maxMessages",
    path: ["overlapMessages"]
  });

export const evidenceWindowBuildRequestSchema = z
  .object({
    sourceDocumentId: sourceDocumentIdSchema,
    timelineMessages: z.array(canonicalTimelineMessageSchema).min(1),
    speakerBindings: z.array(speakerPersonBindingSchema),
    policy: evidenceWindowBuildPolicySchema
  })
  .strict();

export const evidenceWindowBuildResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      evidenceWindows: z.array(evidenceWindowSchema)
    })
    .strict()
});

export const providerWindowOutputSchema = z.union([
  coreWindowOutputSchema,
  dialogueWindowOutputSchema,
  decisionWindowOutputSchema,
  relationshipWindowOutputSchema,
  topicWindowOutputSchema
]);

export const windowExtractionParseRequestSchema = z
  .object({
    domain: personaDomainSchema,
    output: z.unknown()
  })
  .strict();

export const windowExtractionParseResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      parsedOutput: providerWindowOutputSchema
    })
    .strict()
});

export const observationValidationRequestSchema = z
  .object({
    sourceDocumentId: sourceDocumentIdSchema,
    personId: personIdSchema,
    evidenceWindow: evidenceWindowSchema,
    timelineMessages: z.array(canonicalTimelineMessageSchema).min(1),
    candidate: candidateObservationSchema,
    domain: personaDomainSchema,
    patternKey: personaPatternKeySchema
  })
  .strict();

export const observationValidationRejectionSchema = z
  .object({
    reason: z.string().min(1),
    numericViolations: z
      .array(
        z
          .object({
            kind: z.string().min(1),
            text: z.string().min(1)
          })
          .strict()
      )
      .optional()
  })
  .strict();

export const observationValidationResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      observationRecord: observationRecordSchema.optional(),
      evidenceRefs: z.array(evidenceRefSchema),
      counterEvidenceRefs: z.array(evidenceRefSchema),
      rejected: observationValidationRejectionSchema.optional()
    })
    .strict()
});

export const providerTraceValidationStatusSchema = z.enum([
  "candidate",
  "schema_valid",
  "schema_invalid",
  "validation_failed"
]);

export const providerTraceMigrationDispositionSchema = z.enum([
  "stay_repo_owned",
  "mirror_for_experimentation",
  "promote_candidate",
  "reject"
]);

export const providerTracePromptPromotionMetadataSchema = z
  .object({
    providerSurfaceId: z.string().min(1),
    promptTemplateId: z.string().min(1),
    jsonSchemaId: z.string().min(1),
    schemaVersion: z.string().min(1),
    policyVersion: z.string().min(1),
    runtimeParserRef: z.string().min(1),
    migrationDisposition: providerTraceMigrationDispositionSchema,
    promotionId: z.string().min(1).optional(),
    externalImmutableReference: z.string().min(1).optional(),
    localArtifactReference: z.string().min(1).optional()
  })
  .strict();

export const providerTraceCreateRequestSchema = z
  .object({
    providerTraceId: z.string().min(1),
    provider: z.string().min(1),
    model: z.string().min(1),
    requestId: z.string().min(1),
    domain: personaDomainSchema,
    schemaVersion: z.string().min(1),
    evidenceWindowId: evidenceWindowIdSchema,
    requestBody: z.unknown(),
    rawOutput: z.unknown(),
    validationStatus: providerTraceValidationStatusSchema,
    providerResponseId: z.string().min(1).optional(),
    traceStatus: providerTraceRuntimeStatusSchema.optional(),
    parseStatus: providerTraceParseStatusSchema.optional(),
    rawOutputAuditStatus: providerTraceAuditStatusSchema.optional(),
    policyVersion: z.string().min(1).optional(),
    redactedError: providerFailureStateSchema.optional(),
    retryCount: z.number().int().nonnegative().optional(),
    tokenCost: z.number().int().nonnegative().optional(),
    latencyMs: z.number().int().nonnegative().optional(),
    promptPromotion: providerTracePromptPromotionMetadataSchema.optional()
  })
  .strict();

export const providerTraceRecordSchema = z
  .object({
    id: z.string().min(1),
    workspaceId: z.string().min(1),
    provider: z.string().min(1),
    model: z.string().min(1),
    requestId: z.string().min(1),
    providerResponseId: z.string().min(1).optional(),
    domain: personaDomainSchema,
    schemaVersion: z.string().min(1),
    policyVersion: z.string().min(1).optional(),
    evidenceWindowId: evidenceWindowIdSchema,
    requestBody: z.unknown(),
    rawOutput: z.unknown(),
    validationStatus: providerTraceValidationStatusSchema,
    traceStatus: providerTraceRuntimeStatusSchema,
    parseStatus: providerTraceParseStatusSchema,
    rawOutputAuditStatus: providerTraceAuditStatusSchema,
    redactedError: providerFailureStateSchema.optional(),
    retryCount: z.number().int().nonnegative(),
    tokenCost: z.number().int().nonnegative().optional(),
    latencyMs: z.number().int().nonnegative().optional(),
    promptPromotion: providerTracePromptPromotionMetadataSchema.optional(),
    createdAt: z.string().datetime({ offset: true })
  })
  .strict();

export const providerTraceAuditSummarySchema = z
  .object({
    id: z.string().min(1),
    workspaceId: z.string().min(1),
    provider: z.string().min(1),
    model: z.string().min(1),
    requestId: z.string().min(1),
    providerResponseId: z.string().min(1).optional(),
    domain: personaDomainSchema,
    schemaVersion: z.string().min(1),
    policyVersion: z.string().min(1).optional(),
    evidenceWindowId: evidenceWindowIdSchema,
    traceStatus: providerTraceRuntimeStatusSchema,
    parseStatus: providerTraceParseStatusSchema,
    rawOutputAuditStatus: providerTraceAuditStatusSchema,
    retryCount: z.number().int().nonnegative(),
    tokenCost: z.number().int().nonnegative().optional(),
    latencyMs: z.number().int().nonnegative().optional(),
    promptPromotion: providerTracePromptPromotionMetadataSchema.optional(),
    redactedError: providerFailureStateSchema.optional(),
    createdAt: z.string().datetime({ offset: true })
  })
  .strict();

export const providerTraceCreateResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      providerTrace: providerTraceRecordSchema
    })
    .strict()
});

export const providerTraceListResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      providerTraces: z.array(providerTraceAuditSummarySchema)
    })
    .strict()
});

export type EvidenceWindowBuildPolicy = z.infer<typeof evidenceWindowBuildPolicySchema>;
export type EvidenceWindowBuildRequest = z.infer<typeof evidenceWindowBuildRequestSchema>;
export type EvidenceWindowBuildResponse = z.infer<typeof evidenceWindowBuildResponseSchema>;
export type WindowExtractionParseRequest = z.infer<typeof windowExtractionParseRequestSchema>;
export type WindowExtractionParseResponse = z.infer<typeof windowExtractionParseResponseSchema>;
export type ObservationValidationRequest = z.infer<typeof observationValidationRequestSchema>;
export type ObservationValidationResponse = z.infer<typeof observationValidationResponseSchema>;
export type ProviderTraceCreateRequest = z.infer<typeof providerTraceCreateRequestSchema>;
export type ProviderTraceCreateResponse = z.infer<typeof providerTraceCreateResponseSchema>;
export type ProviderTraceAuditSummary = z.infer<typeof providerTraceAuditSummarySchema>;
export type ProviderTraceListResponse = z.infer<typeof providerTraceListResponseSchema>;
export type ProviderTracePromptPromotionMetadata = z.infer<typeof providerTracePromptPromotionMetadataSchema>;
