# Data Model: Prompt Surface Migration Governance

## PromptSurface

Represents one provider-facing prompt use case.

Fields:

- `id`: stable provider call id.
- `domain`: prompt surface domain.
- `purpose`: business purpose of the provider call.
- `currentPromptTemplateId`: currently approved local prompt template id.
- `currentJsonSchemaId`: currently approved local provider JSON schema id.
- `schemaVersion`: provider-facing output schema version.
- `policyVersion`: provider policy version.
- `runtimeParserRef`: runtime parser boundary reference.
- `consumer`: runtime consumer path or owner.
- `status`: active, deprecated, or retired.

Validation rules:

- Every active prompt surface must have exactly one migration disposition.
- Every active prompt surface must have a local prompt id, schema id, policy
  version, parser reference, and consumer.
- Prompt surfaces must not describe autonomous tool-calling behavior unless a
  later spec introduces that scope.

## MigrationDisposition

Records the migration decision for one prompt surface.

Fields:

- `promptSurfaceId`
- `decision`: stay repo-owned, mirror for experimentation, promote candidate, or
  reject.
- `decisionDate`
- `decisionOwner`
- `rationale`
- `expectedBenefit`
- `riskSummary`
- `requiredGates`
- `externalWorkspaceAllowed`: yes or no.
- `productionRuntimeAllowed`: yes or no.

Validation rules:

- `productionRuntimeAllowed` cannot be yes for mutable external-only prompt
  aliases.
- Reject decisions must include rationale and revisit criteria.
- Mirror decisions must include data-handling rules.
- Promote-candidate decisions must identify quality gates and rollback boundary.

## PromptCandidate

Represents a candidate prompt variant tested outside or alongside the local
runtime artifacts.

Fields:

- `candidateId`
- `promptSurfaceId`
- `source`: local draft, external workspace, imported artifact, or manual review.
- `externalReference`: optional immutable external reference.
- `localArtifactReference`: optional local exported artifact reference.
- `templateFormat`: artifact template format.
- `inputFixtureSetId`
- `outputSchemaBinding`
- `policyBinding`
- `parserBinding`
- `createdBy`
- `createdAt`
- `candidateStatus`: draft, under review, rejected, approved for promotion, or
  promoted.

Validation rules:

- A candidate cannot be approved for promotion without fixture evidence,
  reviewer approval, schema binding, policy binding, parser binding, and rollback
  reference.
- A candidate using conversation-derived examples must classify each example as
  synthetic, redacted, or prohibited from external use.
- Candidate output differences must be reviewable before promotion.

## EvaluationFixtureSet

Defines approved examples used for candidate comparison.

Fields:

- `fixtureSetId`
- `promptSurfaceIds`
- `dataClass`: synthetic, redacted, local-only, or prohibited-external.
- `coverageAreas`: schema compliance, forbidden fields, quote precision, window
  membership, numeric guard, bounded answer, replayability.
- `owner`
- `reviewStatus`

Validation rules:

- External experiments may use only synthetic or approved redacted fixtures.
- Local-only fixtures must not be copied into external prompt tools.
- Each promoted prompt candidate must reference at least one reviewed fixture
  set covering its required quality gates.

## PromptEvaluationResult

Captures comparison evidence for one candidate.

Fields:

- `candidateId`
- `fixtureSetId`
- `runDate`
- `schemaCompliance`
- `forbiddenFieldResult`
- `quotePrecisionResult`
- `windowMembershipResult`
- `numericGuardResult`
- `answerBoundaryResult`
- `replayabilityResult`
- `diffSummary`
- `reviewerNotes`

Validation rules:

- Promotion requires all blocking gates to pass.
- Any failed gate must block promotion or be documented as a rejected candidate.
- Evaluation results must distinguish model shape compliance from PRD semantic
  evidence compliance.

## PromptPromotionRecord

Authorizes a prompt candidate for production eligibility.

Fields:

- `promotionId`
- `promptSurfaceId`
- `candidateId`
- `approvedPromptTemplateId`
- `approvedJsonSchemaId`
- `schemaVersion`
- `policyVersion`
- `runtimeParserRef`
- `externalImmutableReference`
- `localArtifactReference`
- `qualityEvidenceRefs`
- `reviewer`
- `approvedAt`
- `rollbackReference`
- `releaseNotes`

Validation rules:

- Promotion records must include exact local artifact content or a reference to a
  repository-controlled artifact.
- Mutable external aliases are insufficient without an immutable reference.
- Rollback reference is mandatory.
- Production provider traces must be able to identify the promotion record used.

## TraceabilityManifest

Describes how provider runs identify prompt provenance.

Fields:

- `providerSurfaceId`
- `promptTemplateId`
- `jsonSchemaId`
- `schemaVersion`
- `policyVersion`
- `runtimeParserRef`
- `promotionId`
- `externalImmutableReference`
- `localArtifactReference`
- `traceFields`
- `replayInstructions`

Validation rules:

- Every promoted prompt surface must have a traceability manifest.
- Replay instructions must work without resolving mutable external tags.
- Trace fields must avoid secrets and raw user conversation text.

## State Transitions

Prompt candidate lifecycle:

```text
draft -> under_review -> approved_for_promotion -> promoted
draft -> under_review -> rejected
promoted -> rollback_requested -> rolled_back
```

Migration disposition lifecycle:

```text
unset -> stay_repo_owned
unset -> mirror_for_experimentation
unset -> promote_candidate
unset -> reject
mirror_for_experimentation -> promote_candidate
promote_candidate -> stay_repo_owned
promote_candidate -> reject
```
