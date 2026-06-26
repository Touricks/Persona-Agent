# Feature Specification: Evidence-Grounded Persona Memory Roadmap

**Feature Branch**: `001-evidence-grounded-persona-memory`

**Created**: 2026-06-27

**Status**: Draft

**Input**: User description: "According to the PRD, organize the roadmap and
write it into the Specify system."

**Product Sources**: `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Freeze Contracts And Quality Gates (Priority: P1)

As a developer, I need the v8 P0 DTOs, provider schemas, numeric guard policy,
identity policy, and snapshot commit boundaries to be frozen before runtime
work starts so that API, worker, DB, web, and tests share one contract surface.

**Why this priority**: All later phases consume these contracts. Runtime code
must not invent parallel DTOs or accept unsupported provider fields.

**Independent Test**: Run contract tests that reject forbidden provider fields,
reject invalid identity sources, enforce `ISODateTimeString`, and validate the
numeric content guard without starting API or web services.

**Acceptance Scenarios**:

1. **Given** provider output with `confidence`, `stability`, `timeScope`,
   `dimension`, `subjectPersonId`, or model-generated ids, **When** contract
   parsing runs, **Then** the output is rejected with a visible reason.
2. **Given** an `IdentityFact` without EvidenceRef-backed assertion evidence,
   **When** the contract validator runs, **Then** the identity fact is rejected.
3. **Given** a contract field that represents cross-process time, **When** the
   schema is reviewed, **Then** it uses `ISODateTimeString` and not `Date`.

---

### User Story 2 - Import Sources And Bind People (Priority: P1)

As a workspace user, I need to upload Feishu `.txt` or JSONL conversations,
review import quality, bind source speakers to stable people, and create an
analysis lens so that downstream persona memory is based on explicit identity
and role choices.

**Why this priority**: Evidence quality and person attribution depend on
canonical input, source spans, stable message ids, confirmed speaker binding,
and lens role separation.

**Independent Test**: Import the reference Feishu input and a JSONL fixture,
verify canonical messages and import quality, bind speakers, create an
AnalysisLens, and confirm unconfirmed speakers are blocked from extraction.

**Acceptance Scenarios**:

1. **Given** a Feishu `.txt` source, **When** import runs, **Then** the system
   converts it to canonical JSONL before downstream modules consume it.
2. **Given** the same source imported twice, **When** canonical timeline messages
   are generated, **Then** stable message ids and source spans are reproduced.
3. **Given** an unconfirmed source speaker, **When** extraction is requested,
   **Then** formal persona memory is blocked until the speaker is bound,
   marked unknown, or ignored.
4. **Given** a user correction or binding statement, **When** it enters the
   system, **Then** it is first represented as a canonical conversation message.

---

### User Story 3 - Extract, Validate, Index, And Aggregate Evidence (Priority: P2)

As an evidence reviewer, I need deterministic evidence windows, provider
candidate observations, quote validation, EvidenceRefs, ObservationRecords,
PersonEvidenceIndex entries, and aggregation policies so that only validated
local observations can become persona patterns.

**Why this priority**: The core product promise is evidence-grounded persona
memory, not one-shot model-written reports.

**Independent Test**: Run fixtures from canonical timeline through window
building, provider output validation, numeric guard, quote validation,
ObservationRecord creation, evidence indexing, and aggregation into scoped
patterns.

**Acceptance Scenarios**:

1. **Given** the same timeline and WindowBuildPolicy, **When** windows are built
   repeatedly, **Then** the EvidenceWindow list is deterministic.
2. **Given** a CandidateObservation referencing a missing message, mismatched
   quote, or message outside the window, **When** validation runs, **Then** no
   EvidenceRef or ObservationRecord is created.
3. **Given** overlapping windows referencing the same source span, **When**
   evidence support is computed, **Then** the span counts as one distinct
   evidence group.
4. **Given** single-window value observations, **When** CoreProfile aggregation
   runs, **Then** no active CoreValuePattern is created until policy evidence
   thresholds are met.

---

### User Story 4 - Commit, Read, Review, And Correct Persona Memory (Priority: P3)

As a workspace user or auditor, I need immutable PersonaRepositoryCommit,
PersonaSnapshot, PersonaHead, PersonaDocument, Persona Profile UI, Evidence
Drawer, Version History, Correction UI, and `/test` audit views so that persona
memory is inspectable, reversible by restore commit, and never rewritten in
place.

**Why this priority**: User trust depends on visible evidence, versioned
snapshots, clear correction semantics, and audit traces.

**Independent Test**: Create a commit from validated observations, read a
PersonaDocument by commit id, expand an Evidence Drawer to original quotes,
submit a correction, and verify a new commit is created without mutating
history.

**Acceptance Scenarios**:

1. **Given** any snapshot build failure, **When** commit finalization runs,
   **Then** PersonaHead does not move.
2. **Given** a restore request for an old commit, **When** restore completes,
   **Then** a new restore commit is created and intermediate history remains.
3. **Given** a persona pattern displayed in UI, **When** the user opens evidence,
   **Then** the drawer traces Pattern -> ObservationRecord -> EvidenceRef ->
   window -> source span -> quote.
4. **Given** lifecycle values such as `active` or `mixed`, **When** UI or answer
   copy renders them, **Then** they are not translated into probability or
   psychological certainty.

---

### User Story 5 - Answer With Evidence Boundaries (Priority: P4)

As a user asking a new question, I need answers pinned to a specific
personaCommitId with direct, applied, bounded, or no-answer modes so that answer
behavior is reproducible and does not exceed available evidence.

**Why this priority**: Persona-grounded Answer closes the P0 loop and proves the
read model can be used without violating evidence boundaries.

**Independent Test**: Ask direct and applied questions against a fixed commit,
inspect AnswerTrace, then move head with a new commit and verify the old answer
trace remains reproducible.

**Acceptance Scenarios**:

1. **Given** any saved Persona Answer, **When** its trace is inspected, **Then**
   it includes an explicit `personaCommitId`.
2. **Given** insufficient evidence for a question, **When** answer generation
   runs, **Then** it returns `bounded` or `no_answer`.
3. **Given** a new commit becomes head, **When** an old answer trace is read,
   **Then** the trace remains tied to its original commit and retrieval context.
4. **Given** selective source replay is requested in P0, **When** the API
   receives it, **Then** the system returns a clear P1 boundary response.

### Edge Cases

- Provider output is valid JSON but contains forbidden fields.
- Feishu parser cannot infer reply links without semantic guessing.
- The same source is imported more than once.
- A window has no signal for one domain but useful signal for another domain.
- A quoted substring differs only by permitted whitespace normalization.
- A third-party statement describes someone else and risks contaminating the
  wrong person's CoreProfile.
- Snapshot creation succeeds for one person but fails for another person in the
  same commit.
- User correction conflicts with previous active patterns.
- Answer retrieval finds evidence gaps but no support for a strong answer.
- Provider configuration is missing, unauthorized, or unreachable.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST treat `docs/prd/PRD_v8.md` and
  `docs/prd/Appendix_v8.md` as the product source for this roadmap.
- **FR-002**: System MUST use `docs/reference/` for Feishu input and provider
  API reference material when implementing parser or provider-facing behavior.
- **FR-003**: System MUST freeze v8 Phase 0 contracts before runtime modules
  depend on them.
- **FR-004**: System MUST support Feishu `.txt` and JSONL source import through
  canonical JSONL conversion.
- **FR-005**: System MUST generate speaker-neutral canonical timeline messages
  with source spans, reply graph data, parser quality, and stable message ids.
- **FR-006**: System MUST maintain SourceDocument lifecycle states for staged,
  merged, failed, and discarded sources.
- **FR-007**: System MUST maintain PersonEntity records and SpeakerPersonBinding
  records with suggested, confirmed, and rejected states.
- **FR-008**: System MUST support binding actions for existing person, new
  person, unknown, and ignore.
- **FR-009**: System MUST represent AnalysisLens roles separately from stable
  person identity.
- **FR-010**: System MUST write user corrections, confirmations, and binding
  statements as canonical conversation messages before they affect memory.
- **FR-011**: System MUST create deterministic, versioned EvidenceWindows from
  canonical timelines.
- **FR-012**: Provider-facing extraction MUST output CandidateObservation through
  fixed domain schemas and must not output forbidden fields.
- **FR-013**: Numeric Content Guard MUST reject non-quoted model-generated
  numbers, frequency claims, and stability claims.
- **FR-014**: Evidence validation MUST verify message ids, quotes, source spans,
  and window membership before creating EvidenceRefs.
- **FR-015**: ObservationRecord creation MUST inject subject person, domain,
  pattern key, scope, evidence refs, and rejection reasons when rejected.
- **FR-016**: PersonEvidenceIndex MUST record person, domain, pattern key,
  evidence role, scope, and dedupe group.
- **FR-017**: Aggregation MUST dedupe evidence before computing
  EvidenceSupportSummary or pattern lifecycle.
- **FR-018**: CoreProfile generation MUST enforce IdentityPolicy and
  CoreValueActivationPolicy.
- **FR-019**: DialogueProfile, DecisionProfile, RelationshipMemory, and
  TopicMemory MUST use fixed schema paths and preserve scope boundaries.
- **FR-020**: Snapshot Commit MUST create immutable PersonaRepositoryCommit and
  PersonaSnapshot records and update PersonaHead only atomically.
- **FR-021**: Restore MUST create a new restore commit rather than modifying
  historical commits or snapshots.
- **FR-022**: PersonaDocument MUST be assembled by explicit person id and commit
  id without consuming CandidateObservation directly.
- **FR-023**: Persona Profile UI MUST expose five-domain persona memory without
  model confidence percentages.
- **FR-024**: Evidence Drawer MUST trace displayed patterns to original quotes.
- **FR-025**: `/test` audit views MUST expose import, binding, window, provider,
  validation, aggregation, commit, snapshot, and answer traces.
- **FR-026**: Persona-grounded Answer MUST pin personaCommitId and return direct,
  applied, bounded, or no_answer modes.
- **FR-027**: P0 MUST reject selective replay, branch, rebase, cherry-pick, or
  history rewrite requests with clear boundary responses.
- **FR-028**: Workspace-level governance MUST support discard before merge,
  full workspace purge, export, and retention policy.
- **FR-029**: External provider availability MUST be checked before
  implementation tasks that require provider-backed behavior.
- **FR-030**: Every changed direct module under `apps/` or `packages/` MUST keep
  a current local README inventory.

### Key Entities *(include if feature involves data)*

- **SourceDocument**: Imported source file and lifecycle metadata.
- **CanonicalInputMessage**: User-provided canonical message line.
- **CanonicalTimelineMessage**: Normalized timeline message with source span and
  parser quality.
- **PersonEntity**: Stable person identity within a workspace.
- **SpeakerPersonBinding**: Mapping from source speaker label to person action.
- **AnalysisLens**: Per-run perspective, target, context, or excluded role.
- **EvidenceWindow**: Deterministic local context container for extraction.
- **CandidateObservation**: Provider-proposed local observation, not formal
  memory.
- **EvidenceRef**: Validated quote and source span reference.
- **ObservationRecord**: Validated observation assigned to a person/domain.
- **PersonEvidenceIndex**: Evidence ownership, dedupe, and role index.
- **IdentityFact**: Evidence-backed identity assertion or confirmation.
- **CoreValuePattern**: Evidence-backed value pattern under CoreProfile.
- **AggregatedPersonaPattern**: Non-core aggregated pattern with lifecycle.
- **EvidenceSupportSummary**: System-computed support and counter-evidence
  counts.
- **PersonaSnapshot**: Complete person read-model image for a commit.
- **PersonaRepositoryCommit**: Immutable workspace commit record.
- **PersonaHead**: Active commit pointer for a workspace.
- **PersonaDocument**: Read model assembled for UI, answer, and export.
- **PersonaAnswer / AnswerTrace**: Evidence-bounded answer and reproducibility
  trace.
- **NumericContentGuardPolicy**: Guard policy for non-evidence numeric claims.

## Roadmap Phases

| Phase | Scope | Exit Gate |
| --- | --- | --- |
| Phase 0 | Contracts freeze and quality harness | Contract tests pass |
| Phase 1 | Import, parser, and source evidence | Import metrics pass |
| Phase 2 | Person registry, speaker binding, lens, correction message | Unconfirmed speaker block pass |
| Phase 3 | Evidence window, provider contract, numeric guard | Schema compliance pass |
| Phase 4 | Quote validation, EvidenceRef, ObservationRecord, index | Quote precision gate |
| Phase 5 | CoreProfile v8 | Core activation fixtures pass |
| Phase 6 | DialogueProfile and DecisionProfile | Domain boundary fixtures pass |
| Phase 7 | RelationshipMemory and TopicMemory | Direction and contamination fixtures pass |
| Phase 8 | Cross-window aggregation, snapshot commit, PersonaDocument | Atomicity and reproducibility pass |
| Phase 9 | Persona profile UI, evidence drawer, version history, `/test` | Audit fixtures pass |
| Phase 10 | Persona-grounded Answer and release hardening | Answer commit coverage 100% |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Standard fixtures achieve 100% contract rejection for forbidden
  provider fields and unsupported numeric claims.
- **SC-002**: Standard JSONL fixtures achieve 100% schema pass rate for accepted
  files.
- **SC-003**: Repeated import of the same source produces stable message ids in
  100% of fixtures.
- **SC-004**: Unconfirmed speakers are blocked from formal persona memory in
  100% of fixtures.
- **SC-005**: Evidence quote validation rejects missing messages, mismatched
  quotes, and window-outside references in 100% of fixtures.
- **SC-006**: Duplicate evidence inflation from overlapping windows is zero in
  dedupe fixtures.
- **SC-007**: Commit atomicity failure count is zero in transaction fixtures.
- **SC-008**: Commit reproducibility and snapshot read reproducibility pass 100%
  of deterministic fixtures.
- **SC-009**: Every saved Persona Answer has Answer Commit Coverage of 100%.
- **SC-010**: UI and answer fixtures show zero lifecycle-as-probability misuse.

## Assumptions

- The repository continues as an independent TypeScript monorepo under
  `person-agent/`.
- P0 uses Node.js >=25, pnpm 10.14.0, Next.js, React, MUI, Hono, Zod,
  Drizzle/Postgres, Redis/BullMQ, Vitest, and Playwright.
- P0 does not add vector DB, graph DB, simulation engine, reward training,
  DynamicContext, DerivedPersonalityView, or selective replay.
- Provider-backed implementation requires healthy `TEXT_BASE_URL`,
  `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` before implementation starts.
- P1 roadmap items start only after P0 ObservationRecord, commit, answer, and
  audit boundaries are stable.
