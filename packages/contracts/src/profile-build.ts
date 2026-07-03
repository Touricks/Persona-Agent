// Profile build DTO schemas for build scope, candidate observations, and merge patches.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  profileSectionSchema,
  strictContractObject
} from "./core";
import { personaDocumentSchema } from "./persona-document";
import { headMovementAuditSchema, personaHeadSchema, personaVersionCommitSchema } from "./version";

export const profileBuildExplainabilityStepNames = [
  "prepare_build",
  "extract_profile_patch",
  "verify_candidate_signals",
  "merge_profile_patch",
  "save_persona_version",
  "retention_cleanup",
  "write_trace"
] as const;

export const profileBuildStepMetadataMap = {
  prepare_build: {
    label: "Prepare build",
    description: "Validate source readiness, speaker bindings, target roles, and build policy before queued work starts."
  },
  extract_profile_patch: {
    label: "Extract five-domain profile candidates",
    description: "Collect candidate profile observations across the five Persona profile domains without writing product memory."
  },
  verify_candidate_signals: {
    label: "Verify candidate signals",
    description: "Check candidate observations against canonical evidence, speaker bindings, role classes, and product policy."
  },
  merge_profile_patch: {
    label: "Merge profile changes",
    description: "Merge verified observations into backend-owned profile changes for each target role."
  },
  save_persona_version: {
    label: "Save Persona version",
    description: "Persist a changed Persona profile version, profile blocks, active head, and head movement audit."
  },
  retention_cleanup: {
    label: "Apply source retention",
    description: "Discard or redact raw source artifacts after a successful merge according to the source retention policy."
  },
  write_trace: {
    label: "Finalize build trace",
    description: "Finalize persisted trace summaries, warnings, and issues so the run can be audited."
  }
} as const satisfies Record<(typeof profileBuildExplainabilityStepNames)[number], { label: string; description: string }>;

export const profileBuildDomainMetadataMap = {
  role_profile: { label: "Role & Identity" },
  dialogue_style: { label: "Dialogue Style" },
  decision_action: { label: "Decision / Action" },
  relationship_memory: { label: "Relationships" },
  topic_memory: { label: "Topics" }
} as const;

export const profileBuildScopeSchema = strictContractObject({
  workspaceId: idStringSchema,
  sourceDocumentIds: z.array(idStringSchema),
  targetRoleIds: z.array(idStringSchema),
  contextRoleIds: z.array(idStringSchema),
  otherRoleIds: z.array(idStringSchema),
  policyVersion: z.string().min(1)
});

export const profileBuildRunStatusSchema = z.enum([
  "queued",
  "running",
  "completed",
  "completed_no_delta",
  "failed",
  "cancelled"
]);

export const profileBuildStepStatusSchema = z.enum(["queued", "running", "succeeded", "rejected", "failed", "skipped"]);

export const profileBuildStepViewStatusSchema = z.enum([
  "not_started",
  "queued",
  "running",
  "succeeded",
  "rejected",
  "failed",
  "skipped"
]);

export const profileBuildExplainabilityStepNameSchema = z.enum(profileBuildExplainabilityStepNames);

export const workflowToolKindSchema = z.enum([
  "normalize",
  "speaker_binding",
  "role_classification",
  "extract",
  "merge",
  "version_save",
  "head_update",
  "trace"
]);

export const startProfileBuildRequestSchema = strictContractObject({
  sourceDocumentIds: z.array(idStringSchema).min(1),
  targetRoleIds: z.array(idStringSchema).min(1),
  contextRoleIds: z.array(idStringSchema).optional(),
  otherRoleIds: z.array(idStringSchema).optional(),
  policyVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  modelRef: z.string().min(1).optional()
});

export const profileBuildRunSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sourceDocumentIds: z.array(idStringSchema),
  targetRoleIds: z.array(idStringSchema),
  contextRoleIds: z.array(idStringSchema),
  otherRoleIds: z.array(idStringSchema),
  status: profileBuildRunStatusSchema,
  policyVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  modelRef: z.string().min(1).optional(),
  resultSummary: z.record(z.string(), z.unknown()),
  warnings: z.array(z.string()),
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

export const profileBuildStepSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  stepName: z.string().min(1),
  status: profileBuildStepStatusSchema,
  inputRef: z.record(z.string(), z.unknown()),
  outputSummary: z.record(z.string(), z.unknown()),
  errorSummary: z.record(z.string(), z.unknown()).optional(),
  startedAt: isoDateTimeStringSchema.optional(),
  finishedAt: isoDateTimeStringSchema.optional(),
  createdAt: isoDateTimeStringSchema
});

export const workflowToolCallSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema.optional(),
  toolName: z.string().min(1),
  toolKind: workflowToolKindSchema,
  inputSummary: z.record(z.string(), z.unknown()),
  outputSummary: z.record(z.string(), z.unknown()),
  status: profileBuildStepStatusSchema,
  idempotencyKey: z.string().min(1),
  createdAt: isoDateTimeStringSchema
});

export const profileBuildOutboxSummarySchema = strictContractObject({
  id: idStringSchema,
  queueName: z.literal("profile-build"),
  jobName: z.literal("start_profile_build"),
  jobId: z.string().min(1)
});

export const startProfileBuildResponseSchema = strictContractObject({
  run: profileBuildRunSchema,
  steps: z.array(profileBuildStepSchema),
  outbox: profileBuildOutboxSummarySchema
});

export const candidateEvidencePointerSchema = strictContractObject({
  messageId: z.string().min(1),
  quote: z.string().min(1),
  role: z.enum(["support", "counter"]).optional()
});

export const candidateScopeHintSchema = strictContractObject({
  topicLabel: z.string().min(1).optional(),
  counterpartSpeakerLabel: z.string().min(1).optional(),
  situationLabel: z.string().min(1).optional()
});

export const candidateObservationSchema = strictContractObject({
  claim: z.string().min(1),
  evidencePointers: z.array(candidateEvidencePointerSchema).min(1),
  scopeHint: candidateScopeHintSchema.optional()
});

export const profilePatchSignalSchema = strictContractObject({
  targetRoleHint: z.string().min(1),
  section: profileSectionSchema,
  observations: z.array(candidateObservationSchema).min(1),
  warnings: z.array(z.string().min(1)).optional()
});

export const profileExtractionSignalSetSchema = strictContractObject({
  signals: z.array(profilePatchSignalSchema),
  warnings: z.array(z.string().min(1)).optional()
});

// Maps each build source document id to its deterministic 1-based extraction source index.
// Both the extraction input builder (worker) and evidence verification (db) must derive the
// index from the same sorted copy of run.sourceDocumentIds so qualified ids resolve symmetrically.
export function buildExtractionSourceIndexMap(sourceDocumentIds: readonly string[]): Map<string, number> {
  const sorted = [...new Set(sourceDocumentIds)].sort();
  return new Map(sorted.map((sourceDocumentId, index) => [sourceDocumentId, index + 1]));
}

// Formats the build-scoped message reference fed to and echoed back by the extraction model.
// The src{N} prefix is a temporary build-local coordinate, not a backend id, so it stays within
// the "model never sees backend ids" boundary while making ids unique across source documents.
export function qualifiedExtractionMessageId(sourceIndex: number, sourceMessageId: string): string {
  return `src${sourceIndex}:${sourceMessageId}`;
}

export const profileCandidateValidationStatusSchema = z.enum(["accepted", "rejected"]);

export const profileCandidateRejectionReasonSchema = z.enum([
  "target_role_unresolved",
  "target_role_not_target",
  "target_role_mismatch",
  "message_outside_build_scope",
  "quote_mismatch",
  "speaker_binding_missing",
  "other_role_excluded",
  "context_role_only_counterpart",
  "unsupported_numeric_or_frequency_claim",
  "no_valid_evidence"
]);

export const profileCandidateEvidenceViewSchema = strictContractObject({
  evidenceRefId: idStringSchema,
  sourceDocumentId: idStringSchema,
  canonicalMessageId: idStringSchema.optional(),
  sourceMessageId: z.string().min(1),
  speakerRoleId: idStringSchema.optional(),
  quote: z.string().min(1),
  quoteMatchStatus: z.enum(["exact", "normalized"]),
  evidenceRole: z.enum(["support", "counter"]),
  createdAt: isoDateTimeStringSchema
});

export const profileVerificationResultViewSchema = strictContractObject({
  validationStatus: profileCandidateValidationStatusSchema,
  rejectionReason: profileCandidateRejectionReasonSchema.optional(),
  evidenceRefIds: z.array(idStringSchema),
  evidenceRefs: z.array(profileCandidateEvidenceViewSchema)
});

export const profileCandidateObservationViewSchema = strictContractObject({
  observationRecordId: idStringSchema,
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  targetRoleId: idStringSchema.optional(),
  section: profileSectionSchema,
  claim: z.string().min(1),
  scope: z.record(z.string(), z.unknown()),
  verification: profileVerificationResultViewSchema,
  createdAt: isoDateTimeStringSchema
});

export const profileDomainCandidateSummarySchema = strictContractObject({
  targetRoleId: idStringSchema.optional(),
  section: profileSectionSchema,
  totalCount: z.number().int().nonnegative(),
  acceptedCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
  rejectionReasons: z.array(
    strictContractObject({
      reason: profileCandidateRejectionReasonSchema,
      count: z.number().int().nonnegative()
    })
  )
});

export const profileBuildCandidateGroupSchema = strictContractObject({
  targetRoleId: idStringSchema.optional(),
  sections: z.array(
    strictContractObject({
      section: profileSectionSchema,
      summary: profileDomainCandidateSummarySchema,
      observations: z.array(profileCandidateObservationViewSchema)
    })
  )
});

export const profileBuildCandidateDetailResponseSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  summaries: z.array(profileDomainCandidateSummarySchema),
  candidatesByTargetRole: z.array(profileBuildCandidateGroupSchema)
});

export const providerTraceParseStatusSchema = z.enum(["parsed", "rejected", "failed"]);

export const providerTraceSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema.optional(),
  providerSurfaceId: z.string().min(1),
  promptTemplateId: z.string().min(1),
  jsonSchemaId: z.string().min(1),
  policyVersion: z.string().min(1),
  modelRef: z.string().min(1).optional(),
  requestHash: z.string().min(1),
  redactedRequest: z.record(z.string(), z.unknown()),
  redactedResponse: z.record(z.string(), z.unknown()).optional(),
  parseStatus: providerTraceParseStatusSchema,
  rejectionReason: z.string().min(1).optional(),
  tokenUsage: z.record(z.string(), z.unknown()).optional(),
  latencyMs: z.number().int().nonnegative().optional(),
  createdAt: isoDateTimeStringSchema
});

export const profileMergePatchSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  targetRoleId: idStringSchema,
  verifiedSignalIds: z.array(idStringSchema),
  sectionPatchRefs: z.array(idStringSchema),
  warnings: z.array(z.string()),
  createdAt: isoDateTimeStringSchema
});

export const savePersonaVersionRequestSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  targetRoleId: idStringSchema,
  documentVersion: z.string().min(1),
  personaDocument: personaDocumentSchema,
  sourceManifest: z.record(z.string(), z.unknown()),
  profileChangeSummary: z.record(z.string(), z.unknown())
});

export const savePersonaVersionStatusSchema = z.enum(["completed", "completed_no_delta"]);

export const savePersonaVersionResultSchema = strictContractObject({
  status: savePersonaVersionStatusSchema,
  run: profileBuildRunSchema,
  commit: personaVersionCommitSchema.optional(),
  document: personaDocumentSchema.optional(),
  head: personaHeadSchema.optional(),
  headMovementAuditId: idStringSchema.optional(),
  documentHash: z.string().min(1).optional()
});

export const restorePersonaHeadRequestSchema = strictContractObject({
  workspaceId: idStringSchema,
  targetRoleId: idStringSchema,
  toCommitId: idStringSchema,
  requestedBy: z.enum(["user", "admin"])
});

export const restorePersonaHeadResultSchema = strictContractObject({
  head: personaHeadSchema,
  headMovementAudit: headMovementAuditSchema
});

export const retentionCleanupResultSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  discardedSourceDocumentIds: z.array(idStringSchema),
  redactedCanonicalMessageCount: z.number().int().nonnegative()
});

export type ProfileBuildScope = z.infer<typeof profileBuildScopeSchema>;
export type ProfileBuildRunStatus = z.infer<typeof profileBuildRunStatusSchema>;
export type ProfileBuildStepStatus = z.infer<typeof profileBuildStepStatusSchema>;
export type ProfileBuildStepViewStatus = z.infer<typeof profileBuildStepViewStatusSchema>;
export type ProfileBuildExplainabilityStepName = z.infer<typeof profileBuildExplainabilityStepNameSchema>;
export type WorkflowToolKind = z.infer<typeof workflowToolKindSchema>;
export type StartProfileBuildRequest = z.infer<typeof startProfileBuildRequestSchema>;
export type ProfileBuildRun = z.infer<typeof profileBuildRunSchema>;
export type ProfileBuildStep = z.infer<typeof profileBuildStepSchema>;
export type WorkflowToolCall = z.infer<typeof workflowToolCallSchema>;
export type ProfileBuildOutboxSummary = z.infer<typeof profileBuildOutboxSummarySchema>;
export type StartProfileBuildResponse = z.infer<typeof startProfileBuildResponseSchema>;
export type CandidateEvidencePointer = z.infer<typeof candidateEvidencePointerSchema>;
export type CandidateScopeHint = z.infer<typeof candidateScopeHintSchema>;
export type CandidateObservation = z.infer<typeof candidateObservationSchema>;
export type ProfilePatchSignal = z.infer<typeof profilePatchSignalSchema>;
export type ProfileExtractionSignalSet = z.infer<typeof profileExtractionSignalSetSchema>;
export type ProfileCandidateValidationStatus = z.infer<typeof profileCandidateValidationStatusSchema>;
export type ProfileCandidateRejectionReason = z.infer<typeof profileCandidateRejectionReasonSchema>;
export type ProfileCandidateEvidenceView = z.infer<typeof profileCandidateEvidenceViewSchema>;
export type ProfileVerificationResultView = z.infer<typeof profileVerificationResultViewSchema>;
export type ProfileCandidateObservationView = z.infer<typeof profileCandidateObservationViewSchema>;
export type ProfileDomainCandidateSummary = z.infer<typeof profileDomainCandidateSummarySchema>;
export type ProfileBuildCandidateDetailResponse = z.infer<typeof profileBuildCandidateDetailResponseSchema>;
export type ProviderTraceParseStatus = z.infer<typeof providerTraceParseStatusSchema>;
export type ProviderTrace = z.infer<typeof providerTraceSchema>;
export type ProfileMergePatch = z.infer<typeof profileMergePatchSchema>;
export type SavePersonaVersionRequest = z.infer<typeof savePersonaVersionRequestSchema>;
export type SavePersonaVersionStatus = z.infer<typeof savePersonaVersionStatusSchema>;
export type SavePersonaVersionResult = z.infer<typeof savePersonaVersionResultSchema>;
export type RestorePersonaHeadRequest = z.infer<typeof restorePersonaHeadRequestSchema>;
export type RestorePersonaHeadResult = z.infer<typeof restorePersonaHeadResultSchema>;
export type RetentionCleanupResult = z.infer<typeof retentionCleanupResultSchema>;
