# Feature Specification: Prompt Surface Migration Governance

**Feature Branch**: `0628_langchain_migration`

**Created**: 2026-06-28

**Status**: Draft

**Input**: User description: "Design a migration plan for adopting LangChain/LangSmith-style prompt assembly, prompt versioning, and prompt/schema binding for Persona Agent provider-facing prompt surfaces, while preserving PRD v8 evidence-first runtime behavior, strict output boundaries, traceability, replayability, and avoiding autonomous tool-calling or multi-agent workflow migration unless separately justified."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Decide The Migration Boundary (Priority: P1)

As a Persona Agent maintainer, I can review each provider-facing prompt surface and decide whether it should stay repo-owned, be mirrored into an external prompt workspace for experimentation, or become eligible for controlled production promotion.

**Why this priority**: The team needs a disciplined migration boundary before adding an external prompt management system, otherwise prompt behavior may drift from PRD v8 evidence and replay requirements.

**Independent Test**: Can be tested by reviewing the migration decision record and confirming every active provider-facing prompt surface has one explicit disposition.

**Acceptance Scenarios**:

1. **Given** the current set of active provider-facing prompt surfaces, **When** a maintainer opens the migration decision record, **Then** every surface has a status of stay, mirror, promote candidate, or reject.
2. **Given** a prompt surface is marked promote candidate, **When** the record is reviewed, **Then** it includes the evidence, quality gates, rollback boundary, and production trace requirements needed before the candidate can be used.

---

### User Story 2 - Experiment Without Production Drift (Priority: P2)

As a prompt owner, I can test external prompt workspace variants using approved redacted or synthetic examples without changing production provider behavior.

**Why this priority**: Prompt experimentation is useful only if it does not silently change committed evidence extraction, persona answer behavior, or audit trace reproducibility.

**Independent Test**: Can be tested by running a prompt experiment and verifying the candidate output comparison is recorded while production prompt identifiers remain unchanged.

**Acceptance Scenarios**:

1. **Given** a prompt owner creates a candidate prompt variant, **When** they compare it against the current prompt on approved fixtures, **Then** the comparison records output differences, schema compliance, evidence-boundary results, and reviewer notes.
2. **Given** an external prompt workspace is unavailable, **When** production extraction or answer flows run, **Then** production behavior remains available from the approved local prompt artifact.

---

### User Story 3 - Promote Approved Prompt Versions (Priority: P3)

As a release owner, I can promote an externally tested prompt version only after it is exported, reviewed, traceable, and reversible.

**Why this priority**: The project requires historical answer and provider traces to remain reproducible even when prompt experiments or external prompt tools evolve.

**Independent Test**: Can be tested by promoting a candidate in a dry-run release package and verifying the package includes exact prompt content, version mapping, gate results, and rollback metadata.

**Acceptance Scenarios**:

1. **Given** a candidate prompt passes required gates, **When** it is promoted, **Then** the release package records the exact external version reference, local prompt artifact, output schema binding, policy binding, parser boundary, and reviewer approval.
2. **Given** a promoted prompt causes unacceptable output drift, **When** a rollback is requested, **Then** the team can identify and restore the previous approved prompt artifact without relying on mutable external tags.

### Edge Cases

- External prompt tags or environments change after a production release.
- External prompt workspace is unavailable, unauthorized, or rate-limited.
- Candidate prompt asks for free dimensions, confidence, stability, time scope, generated identifiers, or other forbidden output fields.
- Candidate prompt encourages tool-calling, autonomous agent collaboration, human-interrupt routing, or workflow behavior outside the current deterministic provider-response chain.
- Candidate output passes JSON shape checks but fails evidence quote precision, window membership, numeric guard, or domain-boundary review.
- Real user conversation text would need to leave the local project boundary for external prompt experimentation.
- A prompt candidate improves one domain while degrading another domain or answer boundedness.
- A promoted prompt cannot be traced back to exact content, reviewer, quality evidence, and rollback version.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The migration plan MUST inventory every active provider-facing prompt surface used for window extraction and persona-grounded answers.
- **FR-002**: Each prompt surface MUST have a migration disposition: stay repo-owned, mirror for external experimentation, promote candidate, or reject.
- **FR-003**: The migration plan MUST preserve PRD v8 evidence-first boundaries: provider outputs remain candidate observations or bounded answers and must not become formal evidence, observations, snapshots, or commits without existing validation.
- **FR-004**: The migration plan MUST require each prompt candidate to be bound to an output schema, policy version, parser boundary, reviewer, evaluation result, and rollback reference before production eligibility.
- **FR-005**: The migration plan MUST separate experiment-only prompt variants from production-approved prompt artifacts.
- **FR-006**: Production behavior MUST remain reproducible from approved local artifacts or immutable exported artifacts, even if the external prompt workspace is unavailable.
- **FR-007**: The migration plan MUST forbid production dependency on mutable external prompt aliases unless they are resolved to immutable version references in the release record.
- **FR-008**: The migration plan MUST define redaction and synthetic-data rules before any conversation-derived examples are used outside the local project boundary.
- **FR-009**: The migration plan MUST require quality gates for schema compliance, forbidden-field rejection, quote precision, window membership, numeric guard behavior, answer commit binding, bounded/no-answer behavior, and replayability before any candidate is promoted.
- **FR-010**: The migration plan MUST explicitly exclude autonomous tool-calling, multi-agent coordination, and human-interrupt runtime behavior from this migration unless a later feature specification approves those behaviors.
- **FR-011**: The migration plan MUST define how production traces identify the exact prompt artifact and migration status used for each provider-backed run.
- **FR-012**: The migration plan MUST define a rollback path for every promoted prompt candidate.
- **FR-013**: The migration plan MUST allow a no-migration outcome for any prompt surface when external management does not improve auditability, maintainability, or prompt iteration quality.

For provider-facing workflows, planning must reference `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, `docs/reference/README.md`, and provider request examples under `docs/reference/`. Secrets must not be embedded in migration records.

### Key Entities

- **Prompt Surface**: A provider-facing prompt use case with a stable business purpose, output boundary, quality gate set, and trace identity.
- **Migration Disposition**: The decision for a prompt surface: stay repo-owned, mirror for experimentation, promote candidate, or reject.
- **Prompt Candidate**: A tested prompt variant that may originate from an external prompt workspace but is not production-approved until gates pass.
- **Promotion Record**: The release record that binds an approved prompt candidate to exact content, version reference, schema boundary, policy boundary, parser boundary, reviewer approval, quality evidence, and rollback reference.
- **Evaluation Fixture Set**: Approved examples used to compare candidate prompt behavior against current behavior.
- **Traceability Manifest**: A record that lets maintainers reproduce which prompt artifact was used for a provider-backed output or answer.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of active provider-facing prompt surfaces have a migration disposition before implementation planning proceeds.
- **SC-002**: 100% of production-eligible prompt candidates have a promotion record with exact content, version reference, schema boundary, policy boundary, parser boundary, reviewer approval, quality evidence, and rollback reference.
- **SC-003**: 0 production provider-backed runs depend on mutable external prompt aliases without an immutable version reference recorded in the release evidence.
- **SC-004**: 100% of promoted prompt candidates pass required evidence-boundary, forbidden-field, numeric guard, answer boundedness, and replayability gates before production eligibility.
- **SC-005**: A maintainer can complete a migration readiness review for one prompt surface in under 30 minutes using the migration record and comparison evidence.
- **SC-006**: 100% of prompt experiments using conversation-derived examples document whether the examples are synthetic, redacted, or prohibited from external use.

## Assumptions

- LangChain/LangSmith-style prompt tooling is the initial candidate for external prompt experimentation and version coordination, but this specification permits a no-migration recommendation.
- The current PRD v8 evidence-first provider-response workflow remains the product authority.
- Production prompt behavior must remain reproducible from repository-controlled or immutable exported artifacts.
- Prompt migration does not change the source of truth for persona evidence, provider output validation, answer trace behavior, or snapshot commits.
- External provider availability checks remain required before implementation work touches provider-backed runtime behavior.
- Real user conversation content is treated as sensitive; prompt experiments should prefer synthetic or redacted fixtures unless a later security review approves broader use.
