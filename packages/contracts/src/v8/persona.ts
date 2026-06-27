import { z } from "zod";

import {
  evidenceGapIdSchema,
  evidenceRefIdSchema,
  observationRecordIdSchema,
  personIdSchema,
  answerTraceIdSchema,
  personaAnswerIdSchema,
  analysisLensIdSchema,
  personaHeadIdSchema,
  personaRepositoryCommitIdSchema,
  personaSnapshotIdSchema,
  sourceDocumentIdSchema,
  workspaceIdSchema
} from "../shared/ids.js";
import { answerModeSchema, commitTriggerSchema, patternLifecycleSchema } from "../shared/statuses.js";
import { observationScopeSchema, personaPatternKeySchema } from "./evidence.js";
import { coreValueKeySchema } from "./provider.js";
import { isoDateTimeStringSchema } from "./source.js";

export const identityFactSchema = z
  .object({
    id: z.string().min(1).optional(),
    statement: z.string().min(1),
    assertionEvidenceRefIds: z.array(evidenceRefIdSchema).min(1),
    confirmationEvidenceRefIds: z.array(evidenceRefIdSchema).optional(),
    firstObservedAt: isoDateTimeStringSchema.optional(),
    lastObservedAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const evidenceSupportSummarySchema = z
  .object({
    distinctEvidenceCount: z.number().int().nonnegative(),
    sourceDocumentCount: z.number().int().nonnegative(),
    supportMessageCount: z.number().int().nonnegative(),
    counterEvidenceCount: z.number().int().nonnegative(),
    firstObservedAt: isoDateTimeStringSchema.optional(),
    lastObservedAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const aggregatedPersonaPatternSchema = z
  .object({
    id: z.string().min(1),
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    snapshotId: personaSnapshotIdSchema,
    patternKey: personaPatternKeySchema,
    summary: z.string().min(1),
    observationIds: z.array(observationRecordIdSchema),
    evidenceSummary: evidenceSupportSummarySchema,
    scope: observationScopeSchema.optional(),
    lifecycle: patternLifecycleSchema,
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const coreValuePatternSchema = z
  .object({
    id: z.string().min(1),
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    snapshotId: personaSnapshotIdSchema,
    valueKey: coreValueKeySchema,
    statement: z.string().min(1),
    behavioralImplications: z.array(z.string().min(1)),
    tradeoff: z
      .object({
        preferredSide: z.string().min(1),
        deprioritizedSide: z.string().min(1).optional(),
        situation: z.string().min(1)
      })
      .strict()
      .optional(),
    motivation: z.string().min(1).optional(),
    scope: observationScopeSchema.optional(),
    limits: z.array(z.string().min(1)).min(1),
    supportingObservationIds: z.array(observationRecordIdSchema),
    counterObservationIds: z.array(observationRecordIdSchema),
    evidenceSummary: evidenceSupportSummarySchema,
    lifecycle: patternLifecycleSchema,
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const coreProfileSchema = z
  .object({
    id: z.string().min(1),
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    snapshotId: personaSnapshotIdSchema,
    identityFacts: z.array(identityFactSchema),
    valueSystem: z.record(z.string().min(1), z.array(coreValuePatternSchema)),
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const dialogueProfileSchema = z
  .object({
    personId: personIdSchema,
    snapshotId: personaSnapshotIdSchema,
    patterns: z.record(z.string().min(1), z.array(aggregatedPersonaPatternSchema)),
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const decisionProfileSchema = z
  .object({
    personId: personIdSchema,
    snapshotId: personaSnapshotIdSchema,
    patterns: z.record(z.string().min(1), z.array(aggregatedPersonaPatternSchema)),
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const relationshipMemorySchema = z
  .object({
    ownerPersonId: personIdSchema,
    counterpartPersonId: personIdSchema,
    snapshotId: personaSnapshotIdSchema,
    patterns: z.record(z.string().min(1), z.array(aggregatedPersonaPatternSchema)),
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const topicMemorySchema = z
  .object({
    personId: personIdSchema,
    snapshotId: personaSnapshotIdSchema,
    topicId: z.string().min(1),
    normalizedTopic: z.string().min(1),
    originalTopicLabels: z.array(z.string().min(1)),
    patterns: z.record(z.string().min(1), z.array(aggregatedPersonaPatternSchema)),
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const evidenceGapSchema = z
  .object({
    id: evidenceGapIdSchema,
    personId: personIdSchema,
    domain: z.enum(["core", "dialogue", "decision", "relationship", "topic"]),
    description: z.string().min(1),
    evidenceRefIds: z.array(evidenceRefIdSchema),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const personaSnapshotSchema = z
  .object({
    id: personaSnapshotIdSchema,
    workspaceId: workspaceIdSchema,
    commitId: personaRepositoryCommitIdSchema,
    personId: personIdSchema,
    coreProfile: coreProfileSchema,
    dialogueProfile: dialogueProfileSchema,
    decisionProfile: decisionProfileSchema,
    relationshipMemories: z.array(relationshipMemorySchema),
    topicMemories: z.array(topicMemorySchema),
    evidenceGaps: z.array(evidenceGapSchema),
    dynamicContext: z.array(z.unknown()).optional(),
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const personaSnapshotRefSchema = z
  .object({
    personId: personIdSchema,
    snapshotId: personaSnapshotIdSchema
  })
  .strict();

export const personaSourceManifestSchema = z
  .object({
    sourceDocumentIds: z.array(sourceDocumentIdSchema),
    sourceHashes: z.array(z.string().min(1))
  })
  .strict();

export const extractorSchemaVersionsSchema = z
  .object({
    core: z.string().min(1),
    dialogue: z.string().min(1),
    decision: z.string().min(1),
    relationship: z.string().min(1),
    topic: z.string().min(1)
  })
  .strict();

export const personaPipelineManifestSchema = z
  .object({
    parserVersion: z.string().min(1),
    windowPolicyVersion: z.string().min(1),
    extractorSchemaVersions: extractorSchemaVersionsSchema,
    aggregationPolicyVersion: z.string().min(1)
  })
  .strict();

export const personaChangeSummarySchema = z
  .object({
    changedPersonIds: z.array(personIdSchema),
    addedPatternCount: z.number().int().nonnegative(),
    disabledPatternCount: z.number().int().nonnegative(),
    changedIdentityFactCount: z.number().int().nonnegative(),
    evidenceGapCount: z.number().int().nonnegative()
  })
  .strict();

export const personaRepositoryCommitSchema = z
  .object({
    id: personaRepositoryCommitIdSchema,
    workspaceId: workspaceIdSchema,
    parentCommitId: personaRepositoryCommitIdSchema.optional(),
    commitNumber: z.number().int().nonnegative(),
    trigger: commitTriggerSchema,
    commitHash: z.string().min(1),
    sourceManifest: personaSourceManifestSchema,
    pipelineManifest: personaPipelineManifestSchema,
    affectedPersonIds: z.array(personIdSchema),
    snapshotRefs: z.array(personaSnapshotRefSchema),
    changeSummary: personaChangeSummarySchema,
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const personaHeadSchema = z
  .object({
    id: personaHeadIdSchema.optional(),
    workspaceId: workspaceIdSchema,
    activeCommitId: personaRepositoryCommitIdSchema.optional(),
    activeCommitNumber: z.number().int().nonnegative().optional(),
    updatedAt: isoDateTimeStringSchema
  })
  .strict();

export const personaDocumentSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema,
    commitNumber: z.number().int().nonnegative(),
    coreProfile: coreProfileSchema,
    dialogueProfile: dialogueProfileSchema,
    decisionProfile: decisionProfileSchema,
    relationshipMemories: z.array(relationshipMemorySchema),
    topicMemories: z.array(topicMemorySchema),
    evidenceGaps: z.array(evidenceGapSchema),
    dynamicContext: z.array(z.unknown()).optional(),
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const answerTraceSchema = z
  .object({
    id: answerTraceIdSchema,
    workspaceId: workspaceIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema,
    lensId: analysisLensIdSchema.optional(),
    question: z.string().min(1),
    retrievedPatternIds: z.array(z.string().min(1)),
    retrievedEvidenceRefIds: z.array(evidenceRefIdSchema),
    evidenceGapIds: z.array(evidenceGapIdSchema),
    boundaryNotes: z.array(z.string().min(1)),
    policyVersion: z.string().min(1),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const personaAnswerSchema = z
  .object({
    id: personaAnswerIdSchema,
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema,
    question: z.string().min(1),
    mode: answerModeSchema,
    answer: z.string().min(1),
    traceId: answerTraceIdSchema,
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const numericContentGuardScopeSchema = z.enum([
  "candidate_claim",
  "pattern_statement",
  "pattern_summary",
  "behavioral_implications",
  "answer_text"
]);

export const numericContentAllowedNumberSourceSchema = z.enum([
  "numbers_verbatim_in_quote",
  "system_computed_evidence_counts",
  "system_computed_timestamps",
  "commit_number",
  "source_span",
  "token_cost_metrics"
]);

export const numericContentGuardPolicySchema = z
  .object({
    forbidModelGeneratedNumbersIn: z.array(numericContentGuardScopeSchema).min(1),
    allowedNumbers: z.array(numericContentAllowedNumberSourceSchema).min(1)
  })
  .strict();

export type IdentityFact = z.infer<typeof identityFactSchema>;
export type EvidenceSupportSummary = z.infer<typeof evidenceSupportSummarySchema>;
export type AggregatedPersonaPattern = z.infer<typeof aggregatedPersonaPatternSchema>;
export type CoreValuePattern = z.infer<typeof coreValuePatternSchema>;
export type CoreProfile = z.infer<typeof coreProfileSchema>;
export type DialogueProfile = z.infer<typeof dialogueProfileSchema>;
export type DecisionProfile = z.infer<typeof decisionProfileSchema>;
export type RelationshipMemory = z.infer<typeof relationshipMemorySchema>;
export type TopicMemory = z.infer<typeof topicMemorySchema>;
export type EvidenceGap = z.infer<typeof evidenceGapSchema>;
export type PersonaSnapshot = z.infer<typeof personaSnapshotSchema>;
export type PersonaSnapshotRef = z.infer<typeof personaSnapshotRefSchema>;
export type PersonaSourceManifest = z.infer<typeof personaSourceManifestSchema>;
export type PersonaPipelineManifest = z.infer<typeof personaPipelineManifestSchema>;
export type PersonaChangeSummary = z.infer<typeof personaChangeSummarySchema>;
export type PersonaRepositoryCommit = z.infer<typeof personaRepositoryCommitSchema>;
export type PersonaHead = z.infer<typeof personaHeadSchema>;
export type PersonaDocument = z.infer<typeof personaDocumentSchema>;
export type AnswerTrace = z.infer<typeof answerTraceSchema>;
export type PersonaAnswer = z.infer<typeof personaAnswerSchema>;
export type NumericContentGuardScope = z.infer<typeof numericContentGuardScopeSchema>;
export type NumericContentAllowedNumberSource = z.infer<typeof numericContentAllowedNumberSourceSchema>;
export type NumericContentGuardPolicy = z.infer<typeof numericContentGuardPolicySchema>;
