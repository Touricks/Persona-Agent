import { z } from "zod";

import {
  jobQueueNames,
  jobQueueNameSchema,
  sourceImportFormatSchema,
  type JobQueueName
} from "../shared/statuses.js";
import {
  analysisLensIdSchema,
  evidenceWindowIdSchema,
  observationRecordIdSchema,
  personIdSchema,
  personaRepositoryCommitIdSchema,
  sourceDocumentIdSchema,
  workspaceIdSchema
} from "../shared/ids.js";
import { personaDomainSchema } from "./evidence.js";

export { jobQueueNames, jobQueueNameSchema, type JobQueueName };

export const importNormalizationJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    importFormat: sourceImportFormatSchema,
    parserPolicyVersion: z.string().min(1)
  })
  .strict();

export const evidenceWindowBuildJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    analysisLensId: analysisLensIdSchema,
    windowPolicyVersion: z.string().min(1)
  })
  .strict();

export const windowExtractionOrchestrationJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    analysisLensId: analysisLensIdSchema,
    windowIds: z.array(evidenceWindowIdSchema).min(1),
    targetPersonIds: z.array(personIdSchema).min(1),
    domains: z.array(personaDomainSchema).min(1).optional()
  })
  .strict();

export const observationValidationJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    providerTraceId: z.string().min(1),
    windowId: evidenceWindowIdSchema,
    personId: personIdSchema,
    domain: z.enum(["core", "dialogue", "decision", "relationship", "topic"])
  })
  .strict();

export const personEvidenceIndexingJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    observationRecordIds: z.array(observationRecordIdSchema).min(1)
  })
  .strict();

export const crossWindowAggregationJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    domain: z.enum(["core", "dialogue", "decision", "relationship", "topic"]),
    policyVersion: z.string().min(1)
  })
  .strict();

export const personaSnapshotBuildJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    parentCommitId: personaRepositoryCommitIdSchema.optional(),
    trigger: z.enum(["source_merge", "user_correction", "pattern_disable", "restore", "no_change"]),
    affectedPersonIds: z.array(personIdSchema).min(1)
  })
  .strict();

export const personaDocumentBuildJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema
  })
  .strict();

export const evaluationJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    fixtureSetId: z.string().min(1),
    gateName: z.string().min(1)
  })
  .strict();

export const jobPayloadSchemas = {
  "import-normalization": importNormalizationJobPayloadSchema,
  "evidence-window-build": evidenceWindowBuildJobPayloadSchema,
  "window-extraction-orchestration": windowExtractionOrchestrationJobPayloadSchema,
  "observation-validation": observationValidationJobPayloadSchema,
  "person-evidence-indexing": personEvidenceIndexingJobPayloadSchema,
  "cross-window-aggregation": crossWindowAggregationJobPayloadSchema,
  "persona-snapshot-build": personaSnapshotBuildJobPayloadSchema,
  "persona-document-build": personaDocumentBuildJobPayloadSchema,
  evaluation: evaluationJobPayloadSchema
} satisfies Record<JobQueueName, z.ZodTypeAny>;

export type JobPayloadSchemas = typeof jobPayloadSchemas;
export type JobPayload<QueueName extends JobQueueName> = z.infer<JobPayloadSchemas[QueueName]>;
export type ImportNormalizationJobPayload = z.infer<typeof importNormalizationJobPayloadSchema>;
export type EvidenceWindowBuildJobPayload = z.infer<typeof evidenceWindowBuildJobPayloadSchema>;
export type WindowExtractionOrchestrationJobPayload = z.infer<typeof windowExtractionOrchestrationJobPayloadSchema>;
export type ObservationValidationJobPayload = z.infer<typeof observationValidationJobPayloadSchema>;
export type PersonEvidenceIndexingJobPayload = z.infer<typeof personEvidenceIndexingJobPayloadSchema>;
export type CrossWindowAggregationJobPayload = z.infer<typeof crossWindowAggregationJobPayloadSchema>;
export type PersonaSnapshotBuildJobPayload = z.infer<typeof personaSnapshotBuildJobPayloadSchema>;
export type PersonaDocumentBuildJobPayload = z.infer<typeof personaDocumentBuildJobPayloadSchema>;
export type EvaluationJobPayload = z.infer<typeof evaluationJobPayloadSchema>;
