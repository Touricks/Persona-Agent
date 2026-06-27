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
  requestIdSchema,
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

export const outboxPublishJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    outboxId: z.string().min(1),
    publisherPolicyVersion: z.string().min(1)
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
    domains: z.array(personaDomainSchema).min(1).optional(),
    schemaVersion: z.string().min(1).optional(),
    policyVersion: z.string().min(1).optional(),
    correlationId: requestIdSchema.optional()
  })
  .strict();

export const observationValidationJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    providerTraceId: z.string().min(1),
    windowId: evidenceWindowIdSchema,
    personId: personIdSchema,
    domain: z.enum(["core", "dialogue", "decision", "relationship", "topic"]),
    schemaVersion: z.string().min(1).optional(),
    policyVersion: z.string().min(1).optional(),
    correlationId: requestIdSchema.optional()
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

export const personaAnswerJobPayloadSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema,
    questionHash: z.string().min(1),
    answerPolicyVersion: z.string().min(1)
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
  "outbox-publish": outboxPublishJobPayloadSchema,
  "evidence-window-build": evidenceWindowBuildJobPayloadSchema,
  "window-extraction-orchestration": windowExtractionOrchestrationJobPayloadSchema,
  "observation-validation": observationValidationJobPayloadSchema,
  "person-evidence-indexing": personEvidenceIndexingJobPayloadSchema,
  "cross-window-aggregation": crossWindowAggregationJobPayloadSchema,
  "persona-snapshot-build": personaSnapshotBuildJobPayloadSchema,
  "persona-document-build": personaDocumentBuildJobPayloadSchema,
  "persona-answer": personaAnswerJobPayloadSchema,
  evaluation: evaluationJobPayloadSchema
} satisfies Record<JobQueueName, z.ZodTypeAny>;

export type JobPayloadSchemas = typeof jobPayloadSchemas;
export type JobPayload<QueueName extends JobQueueName> = z.infer<JobPayloadSchemas[QueueName]>;
export type ImportNormalizationJobPayload = z.infer<typeof importNormalizationJobPayloadSchema>;
export type OutboxPublishJobPayload = z.infer<typeof outboxPublishJobPayloadSchema>;
export type EvidenceWindowBuildJobPayload = z.infer<typeof evidenceWindowBuildJobPayloadSchema>;
export type WindowExtractionOrchestrationJobPayload = z.infer<typeof windowExtractionOrchestrationJobPayloadSchema>;
export type ObservationValidationJobPayload = z.infer<typeof observationValidationJobPayloadSchema>;
export type PersonEvidenceIndexingJobPayload = z.infer<typeof personEvidenceIndexingJobPayloadSchema>;
export type CrossWindowAggregationJobPayload = z.infer<typeof crossWindowAggregationJobPayloadSchema>;
export type PersonaSnapshotBuildJobPayload = z.infer<typeof personaSnapshotBuildJobPayloadSchema>;
export type PersonaDocumentBuildJobPayload = z.infer<typeof personaDocumentBuildJobPayloadSchema>;
export type PersonaAnswerJobPayload = z.infer<typeof personaAnswerJobPayloadSchema>;
export type EvaluationJobPayload = z.infer<typeof evaluationJobPayloadSchema>;

export interface QueueDefinition<QueueName extends JobQueueName = JobQueueName> {
  queueName: QueueName;
  payloadSchemaName: keyof JobPayloadSchemas;
  attempts: number;
  backoff: "fixed" | "exponential" | "provider-aware-exponential";
  concurrency: number;
  timeoutMs: number;
  retention: {
    completed: number;
    failed: number;
  };
  requiresProvider: boolean;
  handlerStatus: "runtime-complete" | "registry-only";
}

export const queueDefinitions = [
  queueDefinition("import-normalization", {
    attempts: 3,
    backoff: "exponential",
    concurrency: 2,
    timeoutMs: 60_000,
    handlerStatus: "runtime-complete"
  }),
  queueDefinition("outbox-publish", {
    attempts: 5,
    backoff: "exponential",
    concurrency: 1,
    timeoutMs: 30_000,
    handlerStatus: "runtime-complete"
  }),
  queueDefinition("evidence-window-build", { attempts: 3, backoff: "exponential", concurrency: 2, timeoutMs: 60_000 }),
  queueDefinition("window-extraction-orchestration", {
    attempts: 3,
    backoff: "provider-aware-exponential",
    concurrency: 1,
    timeoutMs: 180_000,
    requiresProvider: true
  }),
  queueDefinition("observation-validation", { attempts: 2, backoff: "fixed", concurrency: 2, timeoutMs: 60_000 }),
  queueDefinition("person-evidence-indexing", { attempts: 3, backoff: "exponential", concurrency: 2, timeoutMs: 60_000 }),
  queueDefinition("cross-window-aggregation", { attempts: 3, backoff: "exponential", concurrency: 1, timeoutMs: 120_000 }),
  queueDefinition("persona-snapshot-build", { attempts: 3, backoff: "exponential", concurrency: 1, timeoutMs: 120_000 }),
  queueDefinition("persona-document-build", { attempts: 3, backoff: "exponential", concurrency: 2, timeoutMs: 60_000 }),
  queueDefinition("persona-answer", {
    attempts: 2,
    backoff: "provider-aware-exponential",
    concurrency: 1,
    timeoutMs: 180_000,
    requiresProvider: true
  }),
  queueDefinition("evaluation", { attempts: 2, backoff: "exponential", concurrency: 1, timeoutMs: 120_000 })
] as const satisfies readonly QueueDefinition[];

export function getQueueDefinition(queueName: JobQueueName): QueueDefinition {
  const definition = queueDefinitions.find((entry) => entry.queueName === queueName);
  if (!definition) {
    throw new Error(`Unsupported queue ${queueName}.`);
  }
  return definition;
}

export function createDeterministicJobId<QueueName extends JobQueueName>(
  queueName: QueueName,
  payload: JobPayload<QueueName>
): string {
  const parsed = jobPayloadSchemas[queueName].parse(payload) as JobPayload<JobQueueName>;
  switch (queueName) {
    case "import-normalization": {
      const value = parsed as ImportNormalizationJobPayload;
      return `import:${value.sourceDocumentId}:${value.parserPolicyVersion}`;
    }
    case "outbox-publish": {
      const value = parsed as OutboxPublishJobPayload;
      return `outbox:${value.outboxId}`;
    }
    case "evidence-window-build": {
      const value = parsed as EvidenceWindowBuildJobPayload;
      return `window:${value.sourceDocumentId}:${value.analysisLensId}:${value.windowPolicyVersion}`;
    }
    case "window-extraction-orchestration": {
      const value = parsed as WindowExtractionOrchestrationJobPayload;
      return `extract:${value.sourceDocumentId}:${value.analysisLensId}:${stablePayloadHash(value)}`;
    }
    case "observation-validation": {
      const value = parsed as ObservationValidationJobPayload;
      return `validate-${value.providerTraceId}`;
    }
    case "person-evidence-indexing": {
      const value = parsed as PersonEvidenceIndexingJobPayload;
      return `index:${value.observationRecordIds.length === 1 ? value.observationRecordIds[0] : stablePayloadHash(value)}`;
    }
    case "cross-window-aggregation": {
      const value = parsed as CrossWindowAggregationJobPayload;
      return `aggregate:${value.workspaceId}:${value.personId}:${value.domain}:${value.policyVersion}`;
    }
    case "persona-snapshot-build": {
      const value = parsed as PersonaSnapshotBuildJobPayload;
      return `snapshot:${value.workspaceId}:${value.parentCommitId ?? "root"}:${value.trigger}:${stablePayloadHash(value.affectedPersonIds)}`;
    }
    case "persona-document-build": {
      const value = parsed as PersonaDocumentBuildJobPayload;
      return `document:${value.workspaceId}:${value.personaCommitId}:${value.personId}`;
    }
    case "persona-answer": {
      const value = parsed as PersonaAnswerJobPayload;
      return `answer:${value.workspaceId}:${value.personId}:${value.personaCommitId}:${value.questionHash}`;
    }
    case "evaluation": {
      const value = parsed as EvaluationJobPayload;
      return `eval:${value.workspaceId}:${value.fixtureSetId}:${value.gateName}`;
    }
  }
}

function queueDefinition<QueueName extends JobQueueName>(
  queueName: QueueName,
  overrides: Partial<Omit<QueueDefinition<QueueName>, "queueName" | "payloadSchemaName" | "retention">> = {}
): QueueDefinition<QueueName> {
  return {
    queueName,
    payloadSchemaName: queueName,
    attempts: overrides.attempts ?? 3,
    backoff: overrides.backoff ?? "exponential",
    concurrency: overrides.concurrency ?? 1,
    timeoutMs: overrides.timeoutMs ?? 60_000,
    retention: { completed: 100, failed: 100 },
    requiresProvider: overrides.requiresProvider ?? false,
    handlerStatus: overrides.handlerStatus ?? "registry-only"
  };
}

function stablePayloadHash(value: unknown): string {
  const canonical = canonicalStringify(value);
  let left = 0x811c9dc5;
  let right = 0x01000193;
  for (let index = 0; index < canonical.length; index += 1) {
    const char = canonical.charCodeAt(index);
    left ^= char;
    left = Math.imul(left, 0x01000193) >>> 0;
    right ^= char + index;
    right = Math.imul(right, 0x85ebca6b) >>> 0;
  }
  return `${left.toString(16).padStart(8, "0")}${right.toString(16).padStart(8, "0")}`;
}

function canonicalStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, nested]) => `${JSON.stringify(key)}:${canonicalStringify(nested)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
