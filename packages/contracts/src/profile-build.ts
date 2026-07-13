// Profile build DTO schemas for build scope, candidate observations, and merge patches.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  profileSectionSchema,
  strictContractObject,
  type ProfileSection
} from "./core";
import { personaDocumentSchema } from "./persona-document";
import { headMovementAuditSchema, personaHeadSchema, personaVersionCommitSchema } from "./version";

// Emitted with HTTP 409 when a queued/running profile build already exists for the workspace
// (single-flight). The message carries the in-flight runId for diagnostics; the web client
// re-resolves the run through the dedicated Profile Build list/status business reads instead of
// parsing the message or consulting the model-call-only Trace Console.
export const profileBuildRunConflictErrorCode = "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT";

// Emitted with HTTP 503 when no fresh worker heartbeat covers the profile-build queue, and written
// into run.resultSummary.failureCode when the queued watchdog expires an undelivered run.
export const profileBuildWorkerUnavailableErrorCode = "WORKER_UNAVAILABLE";
// Written into run.resultSummary.failureCode when a running run's worker lease expires and the
// sweeper reclaims it (zombie running run).
export const profileBuildRunLeaseExpiredErrorCode = "RUN_LEASE_EXPIRED";

// Per-section extraction step names produced by the per-domain extraction channel.
// Order mirrors profileSectionSchema. The aggregate "extract_profile_patch" step below is kept
// as a rollup entry for Trace UI compatibility; these five are the per-domain breakdown that the
// fixed/langchain runtimes emit from B4 onward (no persisted data produces them before then).
export const profileBuildSectionStepNames = [
  "extract_profile_patch:role_profile",
  "extract_profile_patch:dialogue_style",
  "extract_profile_patch:decision_action",
  "extract_profile_patch:relationship_memory",
  "extract_profile_patch:topic_memory"
] as const;

export const profileBuildExplainabilityStepNames = [
  "prepare_build",
  "extract_profile_patch",
  ...profileBuildSectionStepNames,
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
  "extract_profile_patch:role_profile": {
    label: "Extract Role & Identity candidates",
    description: "Collect Role & Identity candidate observations for the target role in an isolated per-domain extraction channel."
  },
  "extract_profile_patch:dialogue_style": {
    label: "Extract Dialogue Style candidates",
    description: "Collect Dialogue Style candidate observations for the target role in an isolated per-domain extraction channel."
  },
  "extract_profile_patch:decision_action": {
    label: "Extract Decision / Action candidates",
    description: "Collect Decision / Action candidate observations for the target role in an isolated per-domain extraction channel."
  },
  "extract_profile_patch:relationship_memory": {
    label: "Extract Relationship Memory candidates",
    description: "Collect Relationship Memory candidate observations per counterpart in an isolated per-domain extraction channel."
  },
  "extract_profile_patch:topic_memory": {
    label: "Extract Topic Memory candidates",
    description: "Collect Topic Memory candidate observations per topic in an isolated per-domain extraction channel."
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

export type ProfileBuildSectionStepName = `extract_profile_patch:${ProfileSection}`;

// Returns the per-section extraction step name for a profile domain. The persisted step_name column
// is free text, but callers must derive the section step name here so the explainability enum, the
// Trace read model, and the extraction runtimes never drift on the "extract_profile_patch:{section}"
// coordinate.
export function profileBuildSectionStepName(section: ProfileSection): ProfileBuildSectionStepName {
  return `extract_profile_patch:${section}`;
}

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
  "completed_partial",
  "failed",
  "cancelled"
]);

// Per-section extraction outcome recorded in run.resultSummary (resultSummary stays z.record).
// "extracted" carries verified observations, "empty_no_evidence" is an explicit no-evidence emit,
// and the two "failed_*" states drive carry-forward and completed_partial run status downstream.
export const profileBuildSectionStatusSchema = z.enum([
  "extracted",
  "empty_no_evidence",
  "failed_provider",
  "failed_validation"
]);

// Partial map of profile domain to its per-section extraction status. Partial because fail-fast on
// role_profile can short-circuit before the other four domains are attempted, so absent keys are valid.
export const profileBuildSectionStatusMapSchema = z.partialRecord(profileSectionSchema, profileBuildSectionStatusSchema);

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

// S3 clean-cutover business reads. Profile Build owns workflow state, but it must not consume the
// legacy Trace Console envelope (which contains provider-trace and audit data). These DTOs expose
// only the run/status facts required by the Profile Build page.
export const profileBuildRunListResponseSchema = strictContractObject({
  runs: z.array(profileBuildRunSchema)
});

const profileBuildStatusStepViewBaseShape = {
  stepName: profileBuildExplainabilityStepNameSchema,
  label: z.string().min(1),
  description: z.string().min(1),
  status: profileBuildStepViewStatusSchema,
  hasPersistedRow: z.boolean(),
  outputSummary: z.record(z.string(), z.unknown()),
  errorSummary: z.record(z.string(), z.unknown()).optional(),
  startedAt: isoDateTimeStringSchema.optional(),
  finishedAt: isoDateTimeStringSchema.optional()
} as const;

export const profileBuildStatusStepViewBaseSchema = strictContractObject(profileBuildStatusStepViewBaseShape);

export const profileBuildStatusStepViewSchema = strictContractObject({
  ...profileBuildStatusStepViewBaseShape,
  children: z.array(profileBuildStatusStepViewBaseSchema).optional()
});

export const profileBuildStatusDomainProgressSchema = strictContractObject({
  section: profileSectionSchema,
  label: z.string().min(1),
  status: z.enum(["not_started", "recorded"]),
  candidateCount: z.number().int().nonnegative(),
  verifiedCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative()
});

export const profileBuildRunStatusResponseSchema = strictContractObject({
  run: profileBuildRunSchema,
  stepViews: z.array(profileBuildStatusStepViewSchema),
  domainProgress: z.array(profileBuildStatusDomainProgressSchema)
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
  scopeHint: candidateScopeHintSchema.optional(),
  // ADR-019 B1: optional counterpart-view statement, only meaningful for relationship_memory
  // observations and only when the evidence quotes directly show how the counterpart sees the
  // target; the merge applicator ignores it for every other section.
  perceivedCounterpartView: z.string().min(1).optional()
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

// One emitted per-section signal: which target role the observations belong to plus the observations
// themselves. targetRoleHint is required because authoritative verification resolves every candidate
// against a hinted target role; the section is NOT part of the signal (the loop pins it).
export const profileSectionExtractionEmitSignalSchema = strictContractObject({
  targetRoleHint: z.string().min(1),
  observations: z.array(candidateObservationSchema).min(1)
});

// Per-section extraction emit authored by the model for one profile domain. The model-facing JSON
// schema additionally requires an echoed `section`; the worker loop validates the echo against the
// assigned section and strips it before parsing with this contract (section is loop-pinned, never
// trusted from the model). Exactly one of a non-empty signals array or an explicit noEvidence:true
// is allowed; noEvidence must carry a bounded reason so "no evidence" is a logged decision rather
// than a silent gap. Both fixed and langchain runtimes emit this identical shape.
export const profileSectionExtractionEmitSchema = strictContractObject({
  signals: z.array(profileSectionExtractionEmitSignalSchema).min(1).optional(),
  noEvidence: z.literal(true).optional(),
  noEvidenceReason: z.string().min(1).max(300).optional(),
  warnings: z.array(z.string().min(1).max(240)).max(10).optional()
}).superRefine((value, ctx) => {
  // Enforce the signals XOR noEvidence invariant and the mandatory no-evidence reasoning.
  const hasSignals = value.signals !== undefined;
  const declaresNoEvidence = value.noEvidence === true;
  if (hasSignals === declaresNoEvidence) {
    ctx.addIssue({ code: "custom", message: "Emit exactly one of a non-empty signals array or noEvidence:true." });
  }
  if (declaresNoEvidence && value.noEvidenceReason === undefined) {
    ctx.addIssue({ code: "custom", path: ["noEvidenceReason"], message: "noEvidenceReason is required when noEvidence is true." });
  }
  if (hasSignals && value.noEvidenceReason !== undefined) {
    ctx.addIssue({ code: "custom", path: ["noEvidenceReason"], message: "noEvidenceReason must be omitted when signals are provided." });
  }
});

// Canonicalizes provider-valid emit noise the strict contract would otherwise reject (deterministic,
// no semantics change): drops noEvidence:false, empty signal arrays, signal items without observations,
// a noEvidenceReason accompanying real signals, and truncates over-limit reason/warning strings. The
// model-facing JSON schema is deliberately looser than this contract (noEvidence is a plain boolean,
// strings are unbounded), so both runtimes canonicalize before the strict parse instead of failing
// sections on literal-minded structured output.
export function canonicalizeProfileSectionEmitShape(raw: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...raw };
  if (result.noEvidence === false) {
    delete result.noEvidence;
  }
  if (Array.isArray(result.signals)) {
    const signals = result.signals.filter(
      (item) =>
        typeof item === "object" && item !== null && Array.isArray((item as { observations?: unknown }).observations)
          ? (item as { observations: unknown[] }).observations.length > 0
          : true
    );
    if (signals.length === 0) {
      delete result.signals;
    } else {
      result.signals = signals;
    }
  }
  if (result.signals !== undefined && result.noEvidence !== true) {
    delete result.noEvidenceReason;
  }
  if (typeof result.noEvidenceReason === "string" && result.noEvidenceReason.length > 300) {
    result.noEvidenceReason = result.noEvidenceReason.slice(0, 300);
  }
  if (Array.isArray(result.warnings)) {
    const warnings = result.warnings
      .filter((item): item is string => typeof item === "string" && item.length > 0)
      .map((item) => (item.length > 240 ? item.slice(0, 240) : item))
      .slice(0, 10);
    if (warnings.length === 0) {
      delete result.warnings;
    } else {
      result.warnings = warnings;
    }
  }

  return result;
}

// Validates the echoed section, strips it, canonicalizes provider noise, and parses one per-section
// emit against the strict contract. This is the SINGLE emit-acceptance function shared by the fixed
// channel and the agentic loop (parity by construction); the section is loop-pinned and an echo
// mismatch is a contract violation. Unexpected echoed values are model-controlled free text and are
// never embedded verbatim into the returned error message.
export function parseProfileSectionExtractionEmit(
  parsedJson: unknown,
  section: ProfileSection
): { ok: true; emit: ProfileSectionExtractionEmit } | { ok: false; message: string } {
  if (typeof parsedJson !== "object" || parsedJson === null || Array.isArray(parsedJson)) {
    return { ok: false, message: "Provider emit was not a JSON object." };
  }
  const { section: echoedSection, ...rest } = parsedJson as Record<string, unknown>;
  if (echoedSection !== section) {
    const safeEcho = profileSectionSchema.options.includes(echoedSection as ProfileSection)
      ? String(echoedSection)
      : "<non-enum section value>";
    return { ok: false, message: `Provider echoed section '${safeEcho}' but the loop pinned '${section}'.` };
  }
  const parsed = profileSectionExtractionEmitSchema.safeParse(canonicalizeProfileSectionEmitShape(rest));
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Provider emit failed contract parsing." };
  }

  return { ok: true, emit: parsed.data };
}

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
  "synthetic_speech_excluded",
  "no_valid_evidence"
]);

// One dry-run candidate: a role-hinted flat observation (claim + evidence pointers) matching the
// registered model-facing candidate JSON schema. targetRoleHint rides on each candidate because the
// shared verify function resolves candidates per hinted target role.
export const profileSectionVerifyDryrunCandidateSchema = strictContractObject({
  targetRoleHint: z.string().min(1),
  claim: z.string().min(1),
  evidencePointers: z.array(candidateEvidencePointerSchema).min(1),
  scopeHint: candidateScopeHintSchema.optional()
});

// Model-facing dry-run verification input: the candidate observations the extraction loop asks the
// deterministic verifier to pre-check. The model-facing JSON schema additionally requires an echoed
// `section`; the worker loop validates and strips it (section stays loop-pinned). The candidate cap
// bounds a single dry-run call. An empty candidate array is allowed and passes through (T3 "missing
// is not blocking").
export const profileSectionVerifyDryrunInputSchema = strictContractObject({
  candidates: z.array(profileSectionVerifyDryrunCandidateSchema).max(30)
});

export const profileSectionVerifyDryrunDecisionSchema = z.enum(["accept", "reject"]);

// One deterministic dry-run verdict per input candidate, keyed by candidateIndex. rejectionReason,
// remediationHint, and modelFixable carry the shared verify function's remediation guidance (a
// binding/role hard rule is not modelFixable, so the loop should not burn rounds retrying it);
// pointerRepaired flags a deterministic messageId repair. The model never receives backend ids here.
export const profileSectionVerifyDryrunResultItemSchema = strictContractObject({
  candidateIndex: z.number().int().nonnegative(),
  decision: profileSectionVerifyDryrunDecisionSchema,
  rejectionReason: profileCandidateRejectionReasonSchema.optional(),
  remediationHint: z.string().min(1).max(300).optional(),
  modelFixable: z.boolean().optional(),
  pointerRepaired: z.boolean().optional()
});

export const profileSectionVerifyDryrunResultSchema = strictContractObject({
  results: z.array(profileSectionVerifyDryrunResultItemSchema),
  acceptedCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative()
});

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

export const profileMergeSubsectionSchema = z.enum([
  "identityFacts",
  "valuesAndMotivations",
  "preferencesAndBoundaries",
  "tonePatterns",
  "expressionPatterns",
  "repairAndBoundaryPatterns",
  "decisionRecords",
  "knownFactsAboutCounterpart",
  "interactionPatterns",
  "relationshipBoundaries",
  "perceivedCounterpartView",
  "stanceOrPreference",
  "ongoingThreads"
]);

export const profileMergeActionSchema = z.enum(["add", "merge_into", "duplicate", "conflict_keep_existing", "conflict_replace"]);

export const profileMergeDecisionSchema = strictContractObject({
  observationRecordId: idStringSchema,
  action: profileMergeActionSchema,
  subsection: profileMergeSubsectionSchema,
  targetItemId: idStringSchema.optional(),
  topicKeyHint: z.string().min(1).max(120).optional(),
  revisedSummary: z.string().min(1).max(300).optional()
});

export const profileMergeSectionSummarySchema = strictContractObject({
  section: profileSectionSchema,
  counterpartRoleId: idStringSchema.optional(),
  topicKey: z.string().min(1).max(120).optional(),
  summary: z.string().min(1).max(200)
});

export const profileMergeModelOutputSchema = strictContractObject({
  decisions: z.array(profileMergeDecisionSchema),
  sectionSummaries: z.array(profileMergeSectionSummarySchema).max(20).optional(),
  warnings: z.array(z.string().min(1).max(240)).max(20).optional()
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
export type ProfileBuildSectionStatus = z.infer<typeof profileBuildSectionStatusSchema>;
export type ProfileBuildSectionStatusMap = z.infer<typeof profileBuildSectionStatusMapSchema>;
export type ProfileSectionExtractionEmit = z.infer<typeof profileSectionExtractionEmitSchema>;
export type ProfileSectionExtractionEmitSignal = z.infer<typeof profileSectionExtractionEmitSignalSchema>;
export type ProfileSectionVerifyDryrunCandidate = z.infer<typeof profileSectionVerifyDryrunCandidateSchema>;
export type ProfileSectionVerifyDryrunInput = z.infer<typeof profileSectionVerifyDryrunInputSchema>;
export type ProfileSectionVerifyDryrunDecision = z.infer<typeof profileSectionVerifyDryrunDecisionSchema>;
export type ProfileSectionVerifyDryrunResultItem = z.infer<typeof profileSectionVerifyDryrunResultItemSchema>;
export type ProfileSectionVerifyDryrunResult = z.infer<typeof profileSectionVerifyDryrunResultSchema>;
export type ProfileBuildStepStatus = z.infer<typeof profileBuildStepStatusSchema>;
export type ProfileBuildStepViewStatus = z.infer<typeof profileBuildStepViewStatusSchema>;
export type ProfileBuildExplainabilityStepName = z.infer<typeof profileBuildExplainabilityStepNameSchema>;
export type WorkflowToolKind = z.infer<typeof workflowToolKindSchema>;
export type StartProfileBuildRequest = z.infer<typeof startProfileBuildRequestSchema>;
export type ProfileBuildRun = z.infer<typeof profileBuildRunSchema>;
export type ProfileBuildRunListResponse = z.infer<typeof profileBuildRunListResponseSchema>;
export type ProfileBuildStatusStepView = z.infer<typeof profileBuildStatusStepViewSchema>;
export type ProfileBuildStatusDomainProgress = z.infer<typeof profileBuildStatusDomainProgressSchema>;
export type ProfileBuildRunStatusResponse = z.infer<typeof profileBuildRunStatusResponseSchema>;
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
export type ProfileMergeSubsection = z.infer<typeof profileMergeSubsectionSchema>;
export type ProfileMergeAction = z.infer<typeof profileMergeActionSchema>;
export type ProfileMergeDecision = z.infer<typeof profileMergeDecisionSchema>;
export type ProfileMergeSectionSummary = z.infer<typeof profileMergeSectionSummarySchema>;
export type ProfileMergeModelOutput = z.infer<typeof profileMergeModelOutputSchema>;
export type SavePersonaVersionRequest = z.infer<typeof savePersonaVersionRequestSchema>;
export type SavePersonaVersionStatus = z.infer<typeof savePersonaVersionStatusSchema>;
export type SavePersonaVersionResult = z.infer<typeof savePersonaVersionResultSchema>;
export type RestorePersonaHeadRequest = z.infer<typeof restorePersonaHeadRequestSchema>;
export type RestorePersonaHeadResult = z.infer<typeof restorePersonaHeadResultSchema>;
export type RetentionCleanupResult = z.infer<typeof retentionCleanupResultSchema>;
