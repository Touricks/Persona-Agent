import { z } from "zod";

export * from "./shared/errors.js";
export * from "./shared/ids.js";
export * from "./shared/statuses.js";

import {
  analysisLensIdSchema,
  evidenceGapIdSchema,
  evidenceRefIdSchema,
  evidenceWindowIdSchema,
  messageIdSchema,
  observationRecordIdSchema,
  personEvidenceIndexIdSchema,
  personIdSchema,
  personaAnswerIdSchema,
  personaHeadIdSchema,
  personaRepositoryCommitIdSchema,
  personaSnapshotIdSchema,
  sourceDocumentIdSchema,
  speakerBindingIdSchema,
  workspaceIdSchema
} from "./shared/ids.js";
import {
  answerModeSchema,
  bindingStatusSchema,
  commitTriggerSchema,
  evidenceWindowBuildReasonSchema,
  lensRoleSchema,
  messageTypeSchema,
  observationDomainSchema,
  observationRoleSchema,
  parserQualitySchema,
  patternLifecycleSchema,
  personTypeSchema,
  sourceImportFormatSchema,
  sourceMergeStatusSchema,
  sourceParseStatusSchema,
  speakerBindingActionSchema
} from "./shared/statuses.js";

export const contractPackageStatus = "v8-phase-0";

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
  .refine((value) => value.endOffset >= value.startOffset, "endOffset must be greater than or equal to startOffset");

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

export const personEntitySchema = z
  .object({
    id: personIdSchema,
    workspaceId: workspaceIdSchema,
    displayName: z.string().min(1),
    aliases: z.array(z.string().min(1)),
    personType: personTypeSchema,
    createdAt: isoDateTimeStringSchema,
    updatedAt: isoDateTimeStringSchema
  })
  .strict();

export const speakerPersonBindingSchema = z
  .object({
    id: speakerBindingIdSchema,
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    sourceSpeakerId: z.string().min(1),
    sourceSpeakerLabel: z.string().min(1),
    personId: personIdSchema.optional(),
    action: speakerBindingActionSchema,
    status: bindingStatusSchema,
    confirmedByUser: z.boolean(),
    confirmationEvidenceRefIds: z.array(evidenceRefIdSchema).optional(),
    confirmedAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const analysisLensSchema = z
  .object({
    id: analysisLensIdSchema,
    workspaceId: workspaceIdSchema,
    role: lensRoleSchema,
    personId: personIdSchema.optional(),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const evidenceWindowSchema = z
  .object({
    id: evidenceWindowIdSchema,
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    messageIds: z.array(messageIdSchema).min(1),
    buildReasons: z.array(evidenceWindowBuildReasonSchema).min(1),
    overlapGroupId: z.string().min(1).optional(),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const candidateEvidenceItemSchema = z
  .object({
    messageId: messageIdSchema,
    quote: z.string().min(1)
  })
  .strict();

export const candidateObservationSchema = z
  .object({
    claim: z.string().min(1),
    evidence: z.array(candidateEvidenceItemSchema),
    counterEvidence: z.array(candidateEvidenceItemSchema).optional(),
    scopeHints: z.array(z.string().min(1)).optional()
  })
  .strict();

export const evidenceRefSchema = z
  .object({
    id: evidenceRefIdSchema,
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    messageId: messageIdSchema,
    quote: z.string().min(1),
    sourceSpan: sourceSpanSchema,
    dedupeKey: z.string().min(1),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const observationRecordSchema = z
  .object({
    id: observationRecordIdSchema,
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    domain: observationDomainSchema,
    patternKey: z.string().min(1),
    windowId: evidenceWindowIdSchema,
    claim: z.string().min(1),
    evidenceRefIds: z.array(evidenceRefIdSchema).min(1),
    counterEvidenceRefIds: z.array(evidenceRefIdSchema),
    scope: z.array(z.string().min(1)),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const personEvidenceIndexSchema = z
  .object({
    id: personEvidenceIndexIdSchema,
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    observationRecordId: observationRecordIdSchema,
    domain: observationDomainSchema,
    patternKey: z.string().min(1),
    evidenceRole: observationRoleSchema,
    dedupeKey: z.string().min(1),
    createdAt: isoDateTimeStringSchema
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

export const personaPatternSchema = z
  .object({
    id: z.string().min(1),
    domain: observationDomainSchema,
    patternKey: z.string().min(1),
    statement: z.string().min(1),
    lifecycle: patternLifecycleSchema,
    supportingObservationIds: z.array(observationRecordIdSchema),
    counterObservationIds: z.array(observationRecordIdSchema),
    evidenceSummary: evidenceSupportSummarySchema,
    scope: z.array(z.string().min(1)),
    limits: z.string().min(1)
  })
  .strict();

export const coreProfileSchema = z
  .object({
    identityFacts: z.array(personaPatternSchema),
    valueSystem: z.record(z.string().min(1), z.array(personaPatternSchema))
  })
  .strict();

export const personaSnapshotSchema = z
  .object({
    id: personaSnapshotIdSchema,
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema,
    coreProfile: coreProfileSchema,
    dialoguePatterns: z.array(personaPatternSchema),
    decisionPatterns: z.array(personaPatternSchema),
    relationshipPatterns: z.array(personaPatternSchema),
    topicPatterns: z.array(personaPatternSchema),
    evidenceGapIds: z.array(evidenceGapIdSchema),
    generatedAt: isoDateTimeStringSchema
  })
  .strict();

export const personaSnapshotRefSchema = z
  .object({
    personId: personIdSchema,
    snapshotId: personaSnapshotIdSchema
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
    sourceManifestHash: z.string().min(1),
    pipelineManifestHash: z.string().min(1),
    snapshotRefs: z.array(personaSnapshotRefSchema),
    changeSummary: z.string().min(1),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const personaHeadSchema = z
  .object({
    id: personaHeadIdSchema,
    workspaceId: workspaceIdSchema,
    activeCommitId: personaRepositoryCommitIdSchema,
    updatedAt: isoDateTimeStringSchema
  })
  .strict();

export const personaDocumentSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema,
    snapshot: personaSnapshotSchema,
    generatedAt: isoDateTimeStringSchema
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
    retrievedEvidenceRefIds: z.array(evidenceRefIdSchema),
    evidenceGapIds: z.array(evidenceGapIdSchema),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const numericContentGuardPolicySchema = z
  .object({
    forbidModelGeneratedNumbers: z.literal(true),
    forbidModelGeneratedFrequencyClaims: z.literal(true),
    forbidModelGeneratedStabilityClaims: z.literal(true),
    allowQuotedNumbers: z.literal(true),
    allowSystemComputedCounts: z.literal(true)
  })
  .strict();

export type SourceDocument = z.infer<typeof sourceDocumentSchema>;
export type CanonicalInputMessage = z.infer<typeof canonicalInputMessageSchema>;
export type CanonicalTimelineMessage = z.infer<typeof canonicalTimelineMessageSchema>;
export type PersonEntity = z.infer<typeof personEntitySchema>;
export type SpeakerPersonBinding = z.infer<typeof speakerPersonBindingSchema>;
export type AnalysisLens = z.infer<typeof analysisLensSchema>;
export type EvidenceWindow = z.infer<typeof evidenceWindowSchema>;
export type CandidateObservation = z.infer<typeof candidateObservationSchema>;
export type EvidenceRef = z.infer<typeof evidenceRefSchema>;
export type ObservationRecord = z.infer<typeof observationRecordSchema>;
export type PersonEvidenceIndex = z.infer<typeof personEvidenceIndexSchema>;
export type PersonaSnapshot = z.infer<typeof personaSnapshotSchema>;
export type PersonaRepositoryCommit = z.infer<typeof personaRepositoryCommitSchema>;
export type PersonaHead = z.infer<typeof personaHeadSchema>;
export type PersonaDocument = z.infer<typeof personaDocumentSchema>;
export type PersonaAnswer = z.infer<typeof personaAnswerSchema>;
export type NumericContentGuardPolicy = z.infer<typeof numericContentGuardPolicySchema>;
