import { providerSurfaceRegistry } from "./registry.js";
import type { ProviderCallId, ProviderSurfaceRegistryEntry } from "./types.js";

export const migrationDispositionValues = [
  "stay_repo_owned",
  "mirror_for_experimentation",
  "promote_candidate",
  "reject"
] as const;

export const fixtureDataClassValues = [
  "synthetic",
  "redacted",
  "local_only",
  "prohibited_external"
] as const;

export const migrationDataHandlingValues = [
  "synthetic_only",
  "synthetic_or_redacted_only",
  "local_only",
  "prohibited_external"
] as const;

export const promptCandidateStatusValues = [
  "draft",
  "under_review",
  "rejected",
  "approved_for_promotion",
  "promoted",
  "rollback_requested",
  "rolled_back"
] as const;

export const requiredQualityGateValues = [
  "schema_compliance",
  "forbidden_field_rejection",
  "quote_precision",
  "window_membership",
  "numeric_guard",
  "answer_commit_binding",
  "bounded_no_answer",
  "replayability"
] as const;

export type MigrationDisposition = (typeof migrationDispositionValues)[number];
export type FixtureDataClass = (typeof fixtureDataClassValues)[number];
export type MigrationDataHandling = (typeof migrationDataHandlingValues)[number];
export type PromptCandidateStatus = (typeof promptCandidateStatusValues)[number];
export type RequiredQualityGate = (typeof requiredQualityGateValues)[number];
export type ExternalReferenceKind = "none" | "immutable_version" | "mutable_alias_only";
export type PromptCandidateSource = "local_draft" | "external_workspace" | "imported_artifact" | "manual_review";
export type GateResultStatus = "pass" | "fail" | "not_applicable";

export interface ValidationResult {
  ok: boolean;
  issues: string[];
}

export interface PromptMigrationDecisionRecord {
  promptSurfaceId: ProviderCallId;
  decision: MigrationDisposition;
  decisionDate: string;
  decisionOwner: string;
  currentPromptTemplateId: string;
  currentJsonSchemaId: string;
  schemaVersion: string;
  policyVersion: string;
  runtimeParserRef: string;
  consumer: string;
  rationale: string;
  expectedBenefit: string;
  riskSummary: string;
  requiredGates: readonly RequiredQualityGate[];
  externalWorkspaceAllowed: boolean;
  productionRuntimeAllowed: boolean;
  dataHandling: MigrationDataHandling;
  revisitCriteria?: string;
  externalReferenceKind?: ExternalReferenceKind;
  externalImmutableReference?: string;
  localArtifactReference?: string;
}

export interface EvaluationFixtureSet {
  fixtureSetId: string;
  promptSurfaceIds: readonly ProviderCallId[];
  dataClass: FixtureDataClass;
  coverageAreas: readonly RequiredQualityGate[];
  owner: string;
  reviewStatus: "draft" | "approved" | "rejected";
  externalWorkspaceUse: boolean;
  sourceDescription: string;
}

export interface PromptCandidateRecord {
  candidateId: string;
  promptSurfaceId: ProviderCallId;
  source: PromptCandidateSource;
  externalReference?: string;
  externalReferenceKind?: ExternalReferenceKind;
  localArtifactReference?: string;
  templateFormat: string;
  inputFixtureSetId: string;
  outputSchemaBinding: string;
  policyBinding: string;
  parserBinding: string;
  createdBy: string;
  createdAt: string;
  candidateStatus: PromptCandidateStatus;
  evaluationResultIds?: readonly string[];
  reviewerApprovalRef?: string;
  rollbackReference?: string;
}

export interface PromptEvaluationResult {
  evaluationId: string;
  candidateId: string;
  fixtureSetId: string;
  runDate: string;
  gateResults: readonly QualityGateResult[];
  diffSummary: string;
  reviewerNotes: string;
}

export interface QualityGateResult {
  gate: RequiredQualityGate;
  status: GateResultStatus;
  evidenceRef: string;
}

export interface PromptPromotionRecord {
  promotionId: string;
  promptSurfaceId: ProviderCallId;
  candidateId: string;
  approvedPromptTemplateId: string;
  approvedJsonSchemaId: string;
  schemaVersion: string;
  policyVersion: string;
  runtimeParserRef: string;
  externalImmutableReference?: string;
  localArtifactReference: string;
  templateFormat: string;
  qualityEvidenceRefs: readonly string[];
  qualityGateResults?: readonly QualityGateResult[];
  reviewer: string;
  approvedAt: string;
  rollbackReference: {
    promptTemplateId: string;
    promotionId: string;
  };
  releaseNotes: string;
}

export interface TraceabilityManifest {
  providerSurfaceId: ProviderCallId;
  promptTemplateId: string;
  jsonSchemaId: string;
  schemaVersion: string;
  policyVersion: string;
  runtimeParserRef: string;
  promotionId?: string;
  externalImmutableReference?: string;
  localArtifactReference?: string;
  traceFields: readonly string[];
  replayInstructions: readonly string[];
}

export function getActivePromptSurfaces(): readonly ProviderSurfaceRegistryEntry[] {
  return providerSurfaceRegistry.filter((surface) => surface.status === "active");
}

export function validateMigrationDecisionCoverage(
  records: readonly PromptMigrationDecisionRecord[],
  surfaces: readonly ProviderSurfaceRegistryEntry[] = getActivePromptSurfaces()
): ValidationResult {
  const issues: string[] = [];
  const recordsBySurface = new Map<string, PromptMigrationDecisionRecord[]>();

  for (const record of records) {
    const existing = recordsBySurface.get(record.promptSurfaceId) ?? [];
    recordsBySurface.set(record.promptSurfaceId, [...existing, record]);
    issues.push(...validateMigrationDecisionRecord(record).issues);
  }

  for (const surface of surfaces) {
    const matchingRecords = recordsBySurface.get(surface.id) ?? [];
    if (matchingRecords.length === 0) {
      issues.push(`${surface.id}: missing migration decision record`);
    }
    if (matchingRecords.length > 1) {
      issues.push(`${surface.id}: has ${matchingRecords.length} migration decision records`);
    }
  }

  for (const record of records) {
    if (!surfaces.some((surface) => surface.id === record.promptSurfaceId)) {
      issues.push(`${record.promptSurfaceId}: decision does not map to an active provider surface`);
    }
  }

  return toResult(issues);
}

export function validateMigrationDecisionRecord(record: PromptMigrationDecisionRecord): ValidationResult {
  const issues: string[] = [];
  const surface = providerSurfaceRegistry.find((entry) => entry.id === record.promptSurfaceId);

  if (!surface) {
    issues.push(`${record.promptSurfaceId}: unknown provider surface`);
  } else {
    compareField(record.promptSurfaceId, "currentPromptTemplateId", record.currentPromptTemplateId, surface.promptTemplateId, issues);
    compareField(record.promptSurfaceId, "currentJsonSchemaId", record.currentJsonSchemaId, surface.jsonSchemaId, issues);
    compareField(record.promptSurfaceId, "schemaVersion", record.schemaVersion, surface.schemaVersion, issues);
    compareField(record.promptSurfaceId, "policyVersion", record.policyVersion, surface.policyVersion, issues);
    compareField(record.promptSurfaceId, "runtimeParserRef", record.runtimeParserRef, surface.runtimeParserRef, issues);
    compareField(record.promptSurfaceId, "consumer", record.consumer, surface.consumer, issues);
  }

  requireText(record.promptSurfaceId, "decisionDate", record.decisionDate, issues);
  requireText(record.promptSurfaceId, "decisionOwner", record.decisionOwner, issues);
  requireText(record.promptSurfaceId, "rationale", record.rationale, issues);
  requireText(record.promptSurfaceId, "expectedBenefit", record.expectedBenefit, issues);
  requireText(record.promptSurfaceId, "riskSummary", record.riskSummary, issues);

  if (!migrationDispositionValues.includes(record.decision)) {
    issues.push(`${record.promptSurfaceId}: unsupported migration decision ${record.decision}`);
  }
  if (!migrationDataHandlingValues.includes(record.dataHandling)) {
    issues.push(`${record.promptSurfaceId}: unsupported data handling ${record.dataHandling}`);
  }
  if (record.requiredGates.length === 0) {
    issues.push(`${record.promptSurfaceId}: requiredGates must not be empty`);
  }
  for (const gate of record.requiredGates) {
    if (!requiredQualityGateValues.includes(gate)) {
      issues.push(`${record.promptSurfaceId}: unsupported quality gate ${gate}`);
    }
  }
  if (record.decision === "reject" && !hasText(record.revisitCriteria)) {
    issues.push(`${record.promptSurfaceId}: reject decisions require revisitCriteria`);
  }
  if (
    record.decision === "mirror_for_experimentation" &&
    (record.dataHandling === "prohibited_external" || record.dataHandling === "local_only")
  ) {
    issues.push(`${record.promptSurfaceId}: mirror decisions require synthetic or redacted data handling`);
  }
  if (record.decision === "promote_candidate" && !record.requiredGates.includes("replayability")) {
    issues.push(`${record.promptSurfaceId}: promote_candidate decisions require replayability gate`);
  }
  if (record.productionRuntimeAllowed && record.externalReferenceKind === "mutable_alias_only") {
    issues.push(`${record.promptSurfaceId}: production runtime cannot depend on a mutable external alias`);
  }
  if (record.productionRuntimeAllowed && !hasText(record.localArtifactReference)) {
    issues.push(`${record.promptSurfaceId}: production runtime requires a local artifact reference`);
  }
  if (hasText(record.externalImmutableReference) && isMutableExternalReference(record.externalImmutableReference)) {
    issues.push(`${record.promptSurfaceId}: externalImmutableReference must not be a mutable tag or environment alias`);
  }
  if (containsSensitiveMaterial(record)) {
    issues.push(`${record.promptSurfaceId}: migration decision must not include secrets or raw conversation text`);
  }

  return toResult(issues);
}

export function canUseFixtureInExternalWorkspace(dataClass: FixtureDataClass): boolean {
  return dataClass === "synthetic" || dataClass === "redacted";
}

export function validateEvaluationFixtureSet(fixtureSet: EvaluationFixtureSet): ValidationResult {
  const issues: string[] = [];

  requireText(fixtureSet.fixtureSetId, "fixtureSetId", fixtureSet.fixtureSetId, issues);
  requireText(fixtureSet.fixtureSetId, "owner", fixtureSet.owner, issues);
  requireText(fixtureSet.fixtureSetId, "sourceDescription", fixtureSet.sourceDescription, issues);
  if (fixtureSet.promptSurfaceIds.length === 0) {
    issues.push(`${fixtureSet.fixtureSetId}: promptSurfaceIds must not be empty`);
  }
  for (const promptSurfaceId of fixtureSet.promptSurfaceIds) {
    if (!providerSurfaceRegistry.some((surface) => surface.id === promptSurfaceId)) {
      issues.push(`${fixtureSet.fixtureSetId}: unknown prompt surface ${promptSurfaceId}`);
    }
  }
  if (!fixtureDataClassValues.includes(fixtureSet.dataClass)) {
    issues.push(`${fixtureSet.fixtureSetId}: unsupported fixture data class ${fixtureSet.dataClass}`);
  }
  if (fixtureSet.externalWorkspaceUse && !canUseFixtureInExternalWorkspace(fixtureSet.dataClass)) {
    issues.push(`${fixtureSet.fixtureSetId}: ${fixtureSet.dataClass} fixtures cannot leave the local project boundary`);
  }
  if (fixtureSet.externalWorkspaceUse && fixtureSet.reviewStatus !== "approved") {
    issues.push(`${fixtureSet.fixtureSetId}: external workspace fixtures must be approved`);
  }
  if (fixtureSet.coverageAreas.length === 0) {
    issues.push(`${fixtureSet.fixtureSetId}: coverageAreas must not be empty`);
  }
  if (containsSensitiveMaterial(fixtureSet)) {
    issues.push(`${fixtureSet.fixtureSetId}: fixture metadata must not include secrets or raw conversation text`);
  }

  return toResult(issues);
}

export function validatePromptCandidateTransition(from: PromptCandidateStatus, to: PromptCandidateStatus): ValidationResult {
  const allowedTransitions: Record<PromptCandidateStatus, readonly PromptCandidateStatus[]> = {
    draft: ["under_review", "rejected"],
    under_review: ["approved_for_promotion", "rejected"],
    rejected: ["under_review"],
    approved_for_promotion: ["promoted", "rejected"],
    promoted: ["rollback_requested"],
    rollback_requested: ["rolled_back"],
    rolled_back: []
  };

  const issues = allowedTransitions[from]?.includes(to) ? [] : [`candidate transition ${from} -> ${to} is not allowed`];
  return toResult(issues);
}

export function validatePromptCandidateRecord(
  candidate: PromptCandidateRecord,
  fixtureSet?: EvaluationFixtureSet
): ValidationResult {
  const issues: string[] = [];
  const surface = providerSurfaceRegistry.find((entry) => entry.id === candidate.promptSurfaceId);

  if (!surface) {
    issues.push(`${candidate.candidateId}: unknown provider surface ${candidate.promptSurfaceId}`);
  }
  requireText(candidate.candidateId, "candidateId", candidate.candidateId, issues);
  requireText(candidate.candidateId, "createdBy", candidate.createdBy, issues);
  requireText(candidate.candidateId, "createdAt", candidate.createdAt, issues);
  requireText(candidate.candidateId, "templateFormat", candidate.templateFormat, issues);
  requireText(candidate.candidateId, "inputFixtureSetId", candidate.inputFixtureSetId, issues);
  requireText(candidate.candidateId, "outputSchemaBinding", candidate.outputSchemaBinding, issues);
  requireText(candidate.candidateId, "policyBinding", candidate.policyBinding, issues);
  requireText(candidate.candidateId, "parserBinding", candidate.parserBinding, issues);

  if (!promptCandidateStatusValues.includes(candidate.candidateStatus)) {
    issues.push(`${candidate.candidateId}: unsupported candidate status ${candidate.candidateStatus}`);
  }
  if (candidate.externalReferenceKind === "mutable_alias_only") {
    issues.push(`${candidate.candidateId}: mutable external aliases are not production eligible`);
  }
  if (hasText(candidate.externalReference) && isMutableExternalReference(candidate.externalReference)) {
    issues.push(`${candidate.candidateId}: externalReference must resolve to an immutable version before promotion`);
  }
  if (candidate.source === "external_workspace" && !hasText(candidate.externalReference)) {
    issues.push(`${candidate.candidateId}: external workspace candidates require an external reference`);
  }
  if (fixtureSet && candidate.source === "external_workspace" && !canUseFixtureInExternalWorkspace(fixtureSet.dataClass)) {
    issues.push(`${candidate.candidateId}: fixture set ${fixtureSet.fixtureSetId} cannot be copied to an external prompt workspace`);
  }
  if (isProductionCandidateStatus(candidate.candidateStatus)) {
    requireText(candidate.candidateId, "localArtifactReference", candidate.localArtifactReference, issues);
    requireText(candidate.candidateId, "reviewerApprovalRef", candidate.reviewerApprovalRef, issues);
    requireText(candidate.candidateId, "rollbackReference", candidate.rollbackReference, issues);
    if (!candidate.evaluationResultIds || candidate.evaluationResultIds.length === 0) {
      issues.push(`${candidate.candidateId}: production-eligible candidates require evaluationResultIds`);
    }
  }
  if (surface) {
    compareField(candidate.candidateId, "outputSchemaBinding", candidate.outputSchemaBinding, surface.jsonSchemaId, issues);
    compareField(candidate.candidateId, "policyBinding", candidate.policyBinding, surface.policyVersion, issues);
    compareField(candidate.candidateId, "parserBinding", candidate.parserBinding, surface.runtimeParserRef, issues);
  }
  if (containsSensitiveMaterial(candidate)) {
    issues.push(`${candidate.candidateId}: prompt candidate record must not include secrets or raw conversation text`);
  }

  return toResult(issues);
}

export function validatePromptEvaluationResult(evaluation: PromptEvaluationResult): ValidationResult {
  const issues: string[] = [];

  requireText(evaluation.evaluationId, "evaluationId", evaluation.evaluationId, issues);
  requireText(evaluation.evaluationId, "candidateId", evaluation.candidateId, issues);
  requireText(evaluation.evaluationId, "fixtureSetId", evaluation.fixtureSetId, issues);
  requireText(evaluation.evaluationId, "runDate", evaluation.runDate, issues);
  requireText(evaluation.evaluationId, "diffSummary", evaluation.diffSummary, issues);
  if (evaluation.gateResults.length === 0) {
    issues.push(`${evaluation.evaluationId}: gateResults must not be empty`);
  }
  for (const gateResult of evaluation.gateResults) {
    validateGateResult(evaluation.evaluationId, gateResult, issues);
  }

  return toResult(issues);
}

export function validatePromptPromotionRecord(
  promotion: PromptPromotionRecord,
  decision?: PromptMigrationDecisionRecord
): ValidationResult {
  const issues: string[] = [];
  const surface = providerSurfaceRegistry.find((entry) => entry.id === promotion.promptSurfaceId);

  requireText(promotion.promotionId, "promotionId", promotion.promotionId, issues);
  requireText(promotion.promotionId, "candidateId", promotion.candidateId, issues);
  requireText(promotion.promotionId, "approvedPromptTemplateId", promotion.approvedPromptTemplateId, issues);
  requireText(promotion.promotionId, "approvedJsonSchemaId", promotion.approvedJsonSchemaId, issues);
  requireText(promotion.promotionId, "schemaVersion", promotion.schemaVersion, issues);
  requireText(promotion.promotionId, "policyVersion", promotion.policyVersion, issues);
  requireText(promotion.promotionId, "runtimeParserRef", promotion.runtimeParserRef, issues);
  requireText(promotion.promotionId, "localArtifactReference", promotion.localArtifactReference, issues);
  requireText(promotion.promotionId, "templateFormat", promotion.templateFormat, issues);
  requireText(promotion.promotionId, "reviewer", promotion.reviewer, issues);
  requireText(promotion.promotionId, "approvedAt", promotion.approvedAt, issues);
  requireText(promotion.promotionId, "releaseNotes", promotion.releaseNotes, issues);
  requireText(promotion.promotionId, "rollbackReference.promptTemplateId", promotion.rollbackReference.promptTemplateId, issues);
  requireText(promotion.promotionId, "rollbackReference.promotionId", promotion.rollbackReference.promotionId, issues);

  if (!surface) {
    issues.push(`${promotion.promotionId}: unknown provider surface ${promotion.promptSurfaceId}`);
  } else {
    compareField(promotion.promotionId, "approvedJsonSchemaId", promotion.approvedJsonSchemaId, surface.jsonSchemaId, issues);
    compareField(promotion.promotionId, "schemaVersion", promotion.schemaVersion, surface.schemaVersion, issues);
    compareField(promotion.promotionId, "policyVersion", promotion.policyVersion, surface.policyVersion, issues);
    compareField(promotion.promotionId, "runtimeParserRef", promotion.runtimeParserRef, surface.runtimeParserRef, issues);
  }
  if (hasText(promotion.externalImmutableReference) && isMutableExternalReference(promotion.externalImmutableReference)) {
    issues.push(`${promotion.promotionId}: externalImmutableReference must not be a mutable tag or environment alias`);
  }
  if (promotion.qualityEvidenceRefs.length === 0) {
    issues.push(`${promotion.promotionId}: qualityEvidenceRefs must not be empty`);
  }
  if (promotion.qualityGateResults) {
    for (const gateResult of promotion.qualityGateResults) {
      validateGateResult(promotion.promotionId, gateResult, issues);
      if (gateResult.status === "fail") {
        issues.push(`${promotion.promotionId}: failed gate ${gateResult.gate} blocks promotion`);
      }
    }
    if (decision) {
      for (const requiredGate of decision.requiredGates) {
        const gateResult = promotion.qualityGateResults.find((result) => result.gate === requiredGate);
        if (!gateResult || gateResult.status !== "pass") {
          issues.push(`${promotion.promotionId}: missing passing evidence for required gate ${requiredGate}`);
        }
      }
    }
  }
  if (containsSensitiveMaterial(promotion)) {
    issues.push(`${promotion.promotionId}: promotion record must not include secrets or raw conversation text`);
  }

  return toResult(issues);
}

export function validateTraceabilityManifest(manifest: TraceabilityManifest): ValidationResult {
  const issues: string[] = [];
  const surface = providerSurfaceRegistry.find((entry) => entry.id === manifest.providerSurfaceId);

  if (!surface) {
    issues.push(`${manifest.providerSurfaceId}: unknown provider surface`);
  } else {
    compareField(manifest.providerSurfaceId, "promptTemplateId", manifest.promptTemplateId, surface.promptTemplateId, issues);
    compareField(manifest.providerSurfaceId, "jsonSchemaId", manifest.jsonSchemaId, surface.jsonSchemaId, issues);
    compareField(manifest.providerSurfaceId, "schemaVersion", manifest.schemaVersion, surface.schemaVersion, issues);
    compareField(manifest.providerSurfaceId, "policyVersion", manifest.policyVersion, surface.policyVersion, issues);
    compareField(manifest.providerSurfaceId, "runtimeParserRef", manifest.runtimeParserRef, surface.runtimeParserRef, issues);
  }
  for (const field of ["providerSurfaceId", "promptTemplateId", "jsonSchemaId", "schemaVersion", "policyVersion"] as const) {
    if (!manifest.traceFields.includes(field)) {
      issues.push(`${manifest.providerSurfaceId}: traceFields must include ${field}`);
    }
  }
  if (hasText(manifest.promotionId) && !manifest.traceFields.includes("promotionId")) {
    issues.push(`${manifest.providerSurfaceId}: promoted manifests must include promotionId in traceFields`);
  }
  if (hasText(manifest.externalImmutableReference) && isMutableExternalReference(manifest.externalImmutableReference)) {
    issues.push(`${manifest.providerSurfaceId}: externalImmutableReference must not be a mutable tag or environment alias`);
  }
  if (hasText(manifest.promotionId) && !hasText(manifest.localArtifactReference)) {
    issues.push(`${manifest.providerSurfaceId}: promoted manifests require localArtifactReference`);
  }
  if (manifest.replayInstructions.length === 0) {
    issues.push(`${manifest.providerSurfaceId}: replayInstructions must not be empty`);
  }
  if (containsSensitiveMaterial(manifest)) {
    issues.push(`${manifest.providerSurfaceId}: traceability manifest must not include secrets or raw conversation text`);
  }

  return toResult(issues);
}

export function isMutableExternalReference(reference: string): boolean {
  const normalized = reference.trim().toLowerCase();
  return (
    normalized.length === 0 ||
    normalized === "latest" ||
    normalized.endsWith(":latest") ||
    normalized.startsWith("tag:") ||
    normalized.startsWith("env:") ||
    normalized.includes("/tags/") ||
    normalized.includes("/environments/") ||
    normalized.includes("production")
  );
}

function isProductionCandidateStatus(status: PromptCandidateStatus): boolean {
  return status === "approved_for_promotion" || status === "promoted";
}

function validateGateResult(ownerId: string, gateResult: QualityGateResult, issues: string[]): void {
  if (!requiredQualityGateValues.includes(gateResult.gate)) {
    issues.push(`${ownerId}: unsupported gate ${gateResult.gate}`);
  }
  if (!["pass", "fail", "not_applicable"].includes(gateResult.status)) {
    issues.push(`${ownerId}: unsupported gate result status ${gateResult.status}`);
  }
  requireText(ownerId, `${gateResult.gate}.evidenceRef`, gateResult.evidenceRef, issues);
}

function compareField(ownerId: string, field: string, actual: string, expected: string, issues: string[]): void {
  if (actual !== expected) {
    issues.push(`${ownerId}: ${field} must be ${expected}`);
  }
}

function requireText(ownerId: string, field: string, value: string | undefined, issues: string[]): void {
  if (!hasText(value)) {
    issues.push(`${ownerId}: ${field} is required`);
  }
}

function hasText(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function toResult(issues: string[]): ValidationResult {
  return {
    ok: issues.length === 0,
    issues
  };
}

function containsSensitiveMaterial(value: unknown): boolean {
  return collectStrings(value).some((text) => sensitiveMaterialPattern.test(text));
}

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectStrings(item));
  }
  if (!value || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, nested]) => [key, ...collectStrings(nested)]);
}

const sensitiveMaterialPattern =
  /authorization|api[-_]?key|bearer\s+[a-z0-9._-]+|secret|password|raw conversation|verbatim user transcript/i;
