import {
  getProviderSurfaceEntry,
  requiredQualityGateValues,
  type EvaluationFixtureSet,
  type PromptCandidateRecord,
  type PromptEvaluationResult,
  type PromptMigrationDecisionRecord,
  type PromptPromotionRecord,
  type ProviderCallId,
  type ProviderSurfaceRegistryEntry,
  type QualityGateResult,
  type TraceabilityManifest
} from "@persona-agent/provider-surface";

export function buildMigrationDecisionRecord(
  promptSurfaceId: ProviderCallId = "window_extraction.core",
  overrides: Partial<PromptMigrationDecisionRecord> = {}
): PromptMigrationDecisionRecord {
  const surface = getProviderSurfaceEntry(promptSurfaceId);
  return {
    promptSurfaceId: surface.id,
    decision: "mirror_for_experimentation",
    decisionDate: "2026-06-28",
    decisionOwner: "AI/Evidence/Evaluation",
    currentPromptTemplateId: surface.promptTemplateId,
    currentJsonSchemaId: surface.jsonSchemaId,
    schemaVersion: surface.schemaVersion,
    policyVersion: surface.policyVersion,
    runtimeParserRef: surface.runtimeParserRef,
    consumer: surface.consumer,
    rationale: "Improve candidate prompt comparison without changing production runtime authority.",
    expectedBenefit: "Faster prompt review with local replay guarantees.",
    riskSummary: "External mutable references cannot be production authority.",
    requiredGates: requiredQualityGateValues,
    externalWorkspaceAllowed: true,
    productionRuntimeAllowed: false,
    dataHandling: "synthetic_or_redacted_only",
    revisitCriteria: "Promote only after local artifact export, gate evidence, reviewer approval, and rollback reference.",
    externalReferenceKind: "none",
    ...overrides
  };
}

export function buildFixtureSet(overrides: Partial<EvaluationFixtureSet> = {}): EvaluationFixtureSet {
  return {
    fixtureSetId: "fixture_prompt_migration_20260628",
    promptSurfaceIds: ["window_extraction.core"],
    dataClass: "synthetic",
    coverageAreas: requiredQualityGateValues,
    owner: "AI/Evidence/Evaluation",
    reviewStatus: "approved",
    externalWorkspaceUse: true,
    sourceDescription: "Synthetic provider-output and answer-boundary cases only.",
    ...overrides
  };
}

export function buildPromptCandidate(overrides: Partial<PromptCandidateRecord> = {}): PromptCandidateRecord {
  const surface = getProviderSurfaceEntry(overrides.promptSurfaceId ?? "window_extraction.core");
  return {
    candidateId: "candidate_window_extraction_core_20260628_001",
    promptSurfaceId: surface.id,
    source: "external_workspace",
    externalReference: "langsmith://prompts/window-extraction-core/commits/20260628abcdef",
    externalReferenceKind: "immutable_version",
    localArtifactReference: "packages/provider-surface/src/prompts/window-extraction-core.ts",
    templateFormat: "local_provider_prompt_template",
    inputFixtureSetId: "fixture_prompt_migration_20260628",
    outputSchemaBinding: surface.jsonSchemaId,
    policyBinding: surface.policyVersion,
    parserBinding: surface.runtimeParserRef,
    createdBy: "AI/Evidence/Evaluation",
    createdAt: "2026-06-28T00:00:00.000Z",
    candidateStatus: "approved_for_promotion",
    evaluationResultIds: ["eval_window_extraction_core_20260628"],
    reviewerApprovalRef: "review_window_extraction_core_20260628",
    rollbackReference: surface.promptTemplateId,
    ...overrides
  };
}

export function buildPromptEvaluationResult(overrides: Partial<PromptEvaluationResult> = {}): PromptEvaluationResult {
  return {
    evaluationId: "eval_window_extraction_core_20260628",
    candidateId: "candidate_window_extraction_core_20260628_001",
    fixtureSetId: "fixture_prompt_migration_20260628",
    runDate: "2026-06-28T00:00:00.000Z",
    gateResults: buildPassingGateResults(),
    diffSummary: "Candidate output is schema-compatible and preserves PRD v8 evidence boundaries.",
    reviewerNotes: "No forbidden fields or unbounded answer behavior observed.",
    ...overrides
  };
}

export function buildPromptPromotionRecord(
  surface: ProviderSurfaceRegistryEntry = getProviderSurfaceEntry("window_extraction.core"),
  overrides: Partial<PromptPromotionRecord> = {}
): PromptPromotionRecord {
  return {
    promotionId: `promotion_${surface.id.replaceAll(".", "_")}_20260628_001`,
    promptSurfaceId: surface.id,
    candidateId: `candidate_${surface.id.replaceAll(".", "_")}_20260628_001`,
    approvedPromptTemplateId: surface.promptTemplateId,
    approvedJsonSchemaId: surface.jsonSchemaId,
    schemaVersion: surface.schemaVersion,
    policyVersion: surface.policyVersion,
    runtimeParserRef: surface.runtimeParserRef,
    externalImmutableReference: `langsmith://prompts/${surface.id}/commits/20260628abcdef`,
    localArtifactReference: localArtifactForSurface(surface),
    templateFormat: "local_provider_prompt_template",
    qualityEvidenceRefs: ["eval_schema_compliance_20260628", "eval_replayability_20260628"],
    qualityGateResults: buildPassingGateResults(),
    reviewer: "AI/Evidence/Evaluation",
    approvedAt: "2026-06-28T00:00:00.000Z",
    rollbackReference: {
      promptTemplateId: surface.promptTemplateId,
      promotionId: "initial_local_artifact"
    },
    releaseNotes: "Promotes reviewed prompt artifact while preserving schema, policy, parser, and rollback bindings.",
    ...overrides
  };
}

export function buildTraceabilityManifest(
  surface: ProviderSurfaceRegistryEntry = getProviderSurfaceEntry("window_extraction.core"),
  overrides: Partial<TraceabilityManifest> = {}
): TraceabilityManifest {
  return {
    providerSurfaceId: surface.id,
    promptTemplateId: surface.promptTemplateId,
    jsonSchemaId: surface.jsonSchemaId,
    schemaVersion: surface.schemaVersion,
    policyVersion: surface.policyVersion,
    runtimeParserRef: surface.runtimeParserRef,
    promotionId: `promotion_${surface.id.replaceAll(".", "_")}_20260628_001`,
    externalImmutableReference: `langsmith://prompts/${surface.id}/commits/20260628abcdef`,
    localArtifactReference: localArtifactForSurface(surface),
    traceFields: [
      "providerSurfaceId",
      "promptTemplateId",
      "jsonSchemaId",
      "schemaName",
      "schemaVersion",
      "policyVersion",
      "promotionId"
    ],
    replayInstructions: [
      "Resolve local artifact from repository revision.",
      "Use recorded JSON schema and policy version.",
      "Do not resolve mutable external tags during replay."
    ],
    ...overrides
  };
}

export function buildPassingGateResults(): QualityGateResult[] {
  return requiredQualityGateValues.map((gate) => ({
    gate,
    status: "pass",
    evidenceRef: `eval_${gate}_20260628`
  }));
}

function localArtifactForSurface(surface: ProviderSurfaceRegistryEntry): string {
  if (surface.id === "persona_grounded_answer") {
    return "packages/provider-surface/src/prompts/persona-grounded-answer.ts";
  }
  return `packages/provider-surface/src/prompts/${surface.id.replace("window_extraction.", "window-extraction-")}.ts`;
}
