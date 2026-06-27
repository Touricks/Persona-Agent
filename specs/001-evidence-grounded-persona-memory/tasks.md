# Tasks: Evidence-Grounded Persona Memory Roadmap

**Input**: Design documents from `specs/001-evidence-grounded-persona-memory/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`,
`contracts/`, `quickstart.md`, `.specify/memory/constitution.md`

**Tests**: Included because the feature specification defines independent tests
and measurable quality gates for every user story.

**Organization**: Tasks are grouped by user story so each story can be
implemented and validated as an independently testable increment.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel with other marked tasks in the same phase when
  file dependencies are independent.
- **[Story]**: User story label from `spec.md`. Setup, Foundational, and Polish
  tasks do not use story labels.
- Every task includes at least one exact repository file path.

## Phase 1: Setup

**Purpose**: Prepare shared references, fixtures, scripts, and validation
surface before implementation tasks begin.

- [x] T001 Read `docs/prd/PRD_v8.md` and `docs/prd/Appendix_v8.md` and record scoped implementation notes in `specs/001-evidence-grounded-persona-memory/implementation-notes.md`
- [x] T002 [P] Read `docs/reference/input_example/feishu_input.txt` and record parser constraints in `specs/001-evidence-grounded-persona-memory/reference-notes.md`
- [x] T003 [P] Read `docs/reference/responseAPI_example/POST.md`, `docs/reference/responseAPI_example/GET.md`, `docs/reference/responseAPI_example/DELETE.md`, `docs/reference/responseAPI_example/json_schema/post.md`, and `docs/reference/responseAPI_example/json_schema/return.md` and record provider constraints in `specs/001-evidence-grounded-persona-memory/provider-notes.md`
- [x] T004 Create shared v8 fixture guide in `tests/fixtures/v8/README.md`
- [x] T005 [P] Create Feishu import fixture in `tests/fixtures/v8/import/feishu-reference.txt`
- [x] T006 [P] Create accepted JSONL import fixture in `tests/fixtures/v8/import/canonical-input.accepted.jsonl`
- [x] T007 [P] Create rejected JSONL import fixture in `tests/fixtures/v8/import/canonical-input.rejected.jsonl`
- [x] T008 [P] Create provider forbidden-field fixture in `tests/fixtures/v8/provider/forbidden-fields.json`
- [x] T009 [P] Create evidence validation fixture in `tests/fixtures/v8/evidence/quote-validation.json`
- [x] T010 [P] Create commit and answer fixture seed in `tests/fixtures/v8/persona/commit-answer-seed.json`
- [x] T011 Add provider health and phase validation scripts to `package.json`

---

## Phase 2: Foundational

**Purpose**: Blocking infrastructure that must be in place before user story
implementation starts.

**Critical**: Do not start provider-backed implementation tasks until T012 has
passed against the active environment or the user has explicitly changed scope.

- [x] T012 Create external provider availability checker in `scripts/check-provider-health.mjs`
- [x] T013 Add environment schema and provider availability result types in `packages/contracts/src/v8/env.ts`
- [x] T014 [P] Add shared API envelope and boundary response schemas in `packages/contracts/src/v8/api.ts`
- [x] T015 [P] Add shared error code schemas in `packages/contracts/src/v8/errors.ts`
- [x] T016 [P] Add job queue name and payload schemas in `packages/contracts/src/v8/jobs.ts`
- [x] T017 Add v8 contract exports in `packages/contracts/src/index.ts`
- [x] T018 Create v8 database schema barrel in `packages/db/src/schema/index.ts`
- [x] T019 Create repository interface barrel in `packages/db/src/repositories/index.ts`
- [x] T020 Create workspace schema and repository interface in `packages/db/src/schema/workspaces.ts`
- [x] T021 Mount v8 route registry in `apps/api/src/routes/index.ts`
- [x] T022 Update API app route mounting in `apps/api/src/app.ts`
- [x] T023 Update worker queue registry to consume `packages/contracts/src/v8/jobs.ts` in `apps/worker/src/queues.ts`
- [x] T024 Add shared test helpers for API, DB, worker, and fixtures in `tests/helpers/v8.ts`
- [x] T025 Run provider availability checker from `scripts/check-provider-health.mjs` and record pass/fail in `specs/001-evidence-grounded-persona-memory/implementation-notes.md`
- [x] T026 Update foundational module inventories in `packages/contracts/README.md`, `packages/db/README.md`, `apps/api/README.md`, and `apps/worker/README.md`

**Checkpoint**: Foundational contracts, route registry, queue registry, provider
gate, and fixture helpers are ready. User story implementation may begin.

---

## Phase 3: User Story 1 - Freeze Contracts And Quality Gates (Priority: P1) MVP

**Goal**: Freeze v8 P0 DTOs, provider schemas, numeric guard policy, identity
policy, and snapshot commit boundaries before runtime modules consume them.

**Independent Test**: Run contract tests without starting API or web services
and confirm invalid provider fields, identity shortcuts, non-ISO time fields,
and unsupported numeric claims are rejected.

### Tests for User Story 1

- [x] T027 [P] [US1] Add ISO date and source contract tests in `tests/contract/v8-source.contract.test.ts`
- [x] T028 [P] [US1] Add identity and binding policy contract tests in `tests/contract/v8-identity.contract.test.ts`
- [x] T029 [P] [US1] Add provider schema rejection tests in `tests/contract/v8-provider.contract.test.ts`
- [x] T030 [P] [US1] Add numeric content guard tests in `tests/unit/v8-numeric-guard.test.ts`
- [x] T031 [P] [US1] Add snapshot commit boundary tests in `tests/contract/v8-snapshot-commit.contract.test.ts`

### Implementation for User Story 1

- [x] T032 [P] [US1] Implement `ISODateTimeString`, `SourceDocument`, `CanonicalInputMessage`, and `CanonicalTimelineMessage` schemas in `packages/contracts/src/v8/source.ts`
- [x] T033 [P] [US1] Implement `PersonEntity`, `SpeakerPersonBinding`, and `AnalysisLens` schemas in `packages/contracts/src/v8/identity.ts`
- [x] T034 [P] [US1] Implement `EvidenceWindow`, `CandidateObservation`, `EvidenceRef`, `ObservationRecord`, and `PersonEvidenceIndex` schemas in `packages/contracts/src/v8/evidence.ts`
- [x] T035 [P] [US1] Implement five-domain persona, snapshot, document, commit, head, answer, and gap schemas in `packages/contracts/src/v8/persona.ts`
- [x] T036 [P] [US1] Implement provider fixed-domain output schemas and forbidden-field rejection in `packages/contracts/src/v8/provider.ts`
- [x] T037 [P] [US1] Implement snapshot commit trigger and P0 boundary response schemas in `packages/contracts/src/v8/versioning.ts`
- [x] T038 [US1] Implement numeric content guard policy in `packages/persona-core/src/policies/numeric-content-guard.ts`
- [x] T039 [US1] Implement identity confirmation policy in `packages/persona-core/src/policies/identity-policy.ts`
- [x] T040 [US1] Export v8 policies from `packages/persona-core/src/index.ts`
- [x] T041 [US1] Replace legacy contract exports with v8-only exports in `packages/contracts/src/index.ts`
- [x] T042 [US1] Update existing contract tests to use v8 schemas in `tests/unit/v8-contracts.test.ts`
- [x] T043 [US1] Update module inventories for contract and core changes in `packages/contracts/README.md` and `packages/persona-core/README.md`

**Checkpoint**: User Story 1 is complete when contract tests reject unsupported
fields and all downstream modules import only v8 contracts.

---

## Phase 4: User Story 2 - Import Sources And Bind People (Priority: P1)

**Goal**: Import Feishu `.txt` and JSONL sources, generate canonical timeline
messages, review import quality, bind source speakers to people, and create an
AnalysisLens before extraction.

**Independent Test**: Import Feishu and JSONL fixtures, verify stable canonical
messages and import quality, bind speakers, create an AnalysisLens, and confirm
unconfirmed speakers are blocked from extraction.

### Tests for User Story 2

- [x] T044 [P] [US2] Add Feishu parser fixture tests in `tests/unit/import-feishu-parser.test.ts`
- [x] T045 [P] [US2] Add JSONL canonical input parser tests in `tests/unit/import-jsonl-parser.test.ts`
- [x] T046 [P] [US2] Add stable message id tests in `tests/unit/canonical-timeline-ids.test.ts`
- [x] T047 [P] [US2] Add speaker binding and unconfirmed speaker block tests in `tests/unit/speaker-binding-policy.test.ts`
- [x] T048 [P] [US2] Add import API contract tests in `tests/contract/import-api.contract.test.ts`
- [x] T049 [P] [US2] Add binding, people, lens, and correction API contract tests in `tests/contract/identity-api.contract.test.ts`
- [x] T050 [P] [US2] Add import and binding flow integration test in `tests/integration/import-binding-flow.test.ts`
- [x] T051 [P] [US2] Add Import Quality UI Playwright test in `tests/e2e/import-quality.spec.ts`
- [x] T052 [P] [US2] Add Binding and Analysis Lens UI Playwright test in `tests/e2e/binding-lens.spec.ts`

### Implementation for User Story 2

- [x] T053 [P] [US2] Implement source, canonical message, and import quality tables in `packages/db/src/schema/import.ts`
- [x] T054 [P] [US2] Implement people, speaker binding, analysis lens, and correction tables in `packages/db/src/schema/identity.ts`
- [x] T055 [US2] Implement import repositories in `packages/db/src/repositories/import-repository.ts`
- [x] T056 [US2] Implement identity repositories in `packages/db/src/repositories/identity-repository.ts`
- [x] T057 [US2] Implement Feishu text parser using `docs/reference/input_example/feishu_input.txt` constraints in `packages/persona-core/src/import/feishu-parser.ts`
- [x] T058 [US2] Implement JSONL canonical input parser in `packages/persona-core/src/import/jsonl-parser.ts`
- [x] T059 [US2] Implement deterministic canonical timeline builder in `packages/persona-core/src/import/timeline-builder.ts`
- [x] T060 [US2] Implement import quality report builder in `packages/persona-core/src/import/import-quality.ts`
- [x] T061 [US2] Implement speaker binding policy and correction-as-message conversion in `packages/persona-core/src/identity/binding-policy.ts`
- [x] T062 [US2] Implement source import API routes in `apps/api/src/routes/sources.ts`
- [x] T063 [US2] Implement people, speaker binding, analysis lens, and correction API routes in `apps/api/src/routes/identity.ts`
- [x] T064 [US2] Implement import normalization job in `apps/worker/src/jobs/import-normalization.ts`
- [x] T065 [US2] Add import queue wiring in `apps/worker/src/worker.ts`
- [x] T066 [US2] Implement Import Quality page with MUI upload, table, warnings, loading, empty, failed, and discarded states in `apps/web/app/import/page.tsx`
- [x] T067 [US2] Implement Speaker Binding and Analysis Lens page with MUI forms, menus, validation, and error states in `apps/web/app/bindings/page.tsx`
- [x] T068 [US2] Add shared MUI import and binding components in `packages/ui/src/v8/import-binding.tsx`
- [x] T069 [US2] Update module inventories for import and binding work in `apps/api/README.md`, `apps/worker/README.md`, `apps/web/README.md`, `packages/db/README.md`, `packages/persona-core/README.md`, and `packages/ui/README.md`

**Checkpoint**: User Story 2 is complete when the import and binding fixtures
pass, unconfirmed speakers are blocked, and UI surfaces expose MUI states.

---

## Phase 5: User Story 3 - Extract, Validate, Index, And Aggregate Evidence (Priority: P2)

**Goal**: Build deterministic evidence windows, validate provider
CandidateObservations, create EvidenceRefs and ObservationRecords, index person
evidence, and aggregate validated observations into scoped persona patterns.

**Independent Test**: Run canonical timeline fixtures through window building,
provider output validation, numeric guard, quote validation, evidence indexing,
and aggregation into scoped patterns.

### Tests for User Story 3

- [x] T070 [P] [US3] Add deterministic EvidenceWindow tests in `tests/unit/evidence-window-builder.test.ts`
- [x] T071 [P] [US3] Add provider output schema tests for all domains in `tests/contract/provider-output.contract.test.ts`
- [x] T072 [P] [US3] Add provider trace storage tests in `tests/integration/provider-trace.test.ts`
- [x] T073 [P] [US3] Add quote validation and window membership tests in `tests/unit/evidence-validation.test.ts`
- [x] T074 [P] [US3] Add ObservationRecord and PersonEvidenceIndex integration tests in `tests/integration/evidence-records.test.ts`
- [x] T075 [P] [US3] Add dedupe and EvidenceSupportSummary tests in `tests/unit/evidence-dedupe.test.ts`
- [x] T076 [P] [US3] Add CoreProfile activation policy tests in `tests/unit/core-profile-aggregation.test.ts`
- [x] T077 [P] [US3] Add DialogueProfile and DecisionProfile boundary tests in `tests/unit/dialogue-decision-aggregation.test.ts`
- [x] T078 [P] [US3] Add RelationshipMemory direction and contamination tests in `tests/unit/relationship-aggregation.test.ts`
- [x] T079 [P] [US3] Add TopicMemory scope boundary tests in `tests/unit/topic-aggregation.test.ts`
- [x] T080 [P] [US3] Add evidence audit API contract tests in `tests/contract/evidence-api.contract.test.ts`
- [x] T081 [P] [US3] Add evidence audit UI Playwright test in `tests/e2e/evidence-audit.spec.ts`

### Implementation for User Story 3

- [x] T082 [US3] Run provider availability checker from `scripts/check-provider-health.mjs` before editing provider-backed files in `packages/ai/src/v8/provider.ts`
- [x] T083 [P] [US3] Implement EvidenceWindow, provider trace, EvidenceRef, ObservationRecord, and PersonEvidenceIndex tables in `packages/db/src/schema/evidence.ts`
- [x] T084 [US3] Implement evidence repositories in `packages/db/src/repositories/evidence-repository.ts`
- [x] T085 [P] [US3] Implement deterministic window builder in `packages/persona-core/src/evidence/window-builder.ts`
- [x] T086 [P] [US3] Implement quote validator and source span checker in `packages/persona-core/src/evidence/quote-validator.ts`
- [x] T087 [P] [US3] Implement ObservationRecord validator in `packages/persona-core/src/evidence/observation-validator.ts`
- [x] T088 [P] [US3] Implement PersonEvidenceIndex and dedupe policy in `packages/persona-core/src/evidence/person-evidence-index.ts`
- [x] T089 [P] [US3] Implement EvidenceSupportSummary calculator in `packages/persona-core/src/evidence/support-summary.ts`
- [x] T090 [US3] Implement provider client wrapper using `docs/reference/responseAPI_example/POST.md` constraints in `packages/ai/src/v8/provider.ts`
- [x] T091 [US3] Implement provider prompt templates and output parsers in `packages/ai/src/v8/window-extraction.ts`
- [x] T092 [US3] Implement provider trace redaction in `packages/ai/src/v8/provider-trace.ts`
- [x] T093 [US3] Implement evidence window build API route in `apps/api/src/routes/evidence-windows.ts`
- [x] T094 [US3] Implement window extraction and provider trace API routes in `apps/api/src/routes/window-extractions.ts`
- [x] T095 [US3] Implement observation validation API route in `apps/api/src/routes/observations.ts`
- [x] T096 [US3] Implement evidence window build worker job in `apps/worker/src/jobs/evidence-window-build.ts`
- [x] T097 [US3] Implement window extraction orchestration worker job in `apps/worker/src/jobs/window-extraction-orchestration.ts`
- [x] T098 [US3] Implement observation validation worker job in `apps/worker/src/jobs/observation-validation.ts`
- [x] T099 [US3] Implement person evidence indexing worker job in `apps/worker/src/jobs/person-evidence-indexing.ts`
- [x] T100 [P] [US3] Implement CoreProfile aggregation policy in `packages/persona-core/src/aggregation/core-profile.ts`
- [x] T101 [P] [US3] Implement DialogueProfile aggregation policy in `packages/persona-core/src/aggregation/dialogue-profile.ts`
- [x] T102 [P] [US3] Implement DecisionProfile aggregation policy in `packages/persona-core/src/aggregation/decision-profile.ts`
- [x] T103 [P] [US3] Implement RelationshipMemory aggregation policy in `packages/persona-core/src/aggregation/relationship-memory.ts`
- [x] T104 [P] [US3] Implement TopicMemory aggregation policy in `packages/persona-core/src/aggregation/topic-memory.ts`
- [x] T105 [US3] Implement cross-window aggregation worker job in `apps/worker/src/jobs/cross-window-aggregation.ts`
- [x] T106 [US3] Implement evidence audit page with MUI tables, drawers, rejection states, and raw output panels in `apps/web/app/test/evidence/page.tsx`
- [x] T107 [US3] Add shared evidence audit UI components in `packages/ui/src/v8/evidence-audit.tsx`
- [x] T108 [US3] Update module inventories for evidence and aggregation work in `apps/api/README.md`, `apps/worker/README.md`, `apps/web/README.md`, `packages/ai/README.md`, `packages/db/README.md`, `packages/persona-core/README.md`, and `packages/ui/README.md`

**Checkpoint**: User Story 3 is complete when invalid provider output cannot
create EvidenceRefs, evidence dedupe is reproducible, and aggregation respects
domain and scope boundaries.

---

## Phase 6: User Story 4 - Commit, Read, Review, And Correct Persona Memory (Priority: P3)

**Goal**: Create immutable commits, snapshots, heads, PersonaDocuments,
Evidence Drawer, Version History, Correction UI, and `/test` audit views.

**Independent Test**: Create a commit from validated observations, read a
PersonaDocument by commit id, trace a pattern to original quotes, submit a
correction, and verify a new commit is created without mutating history.

### Tests for User Story 4

- [x] T109 [P] [US4] Add commit atomicity and PersonaHead tests in `tests/integration/persona-commit-atomicity.test.ts`
- [x] T110 [P] [US4] Add restore commit tests in `tests/integration/persona-restore.test.ts`
- [x] T111 [P] [US4] Add PersonaDocument read reproducibility tests in `tests/integration/persona-document-read.test.ts`
- [x] T112 [P] [US4] Add correction creates new commit tests in `tests/integration/persona-correction-commit.test.ts`
- [x] T113 [P] [US4] Add lifecycle-not-probability render tests in `tests/unit/lifecycle-display-policy.test.ts`
- [x] T114 [P] [US4] Add Persona Profile and Evidence Drawer Playwright test in `tests/e2e/persona-profile-evidence.spec.ts`
- [x] T115 [P] [US4] Add Version History and Restore Playwright test in `tests/e2e/version-history.spec.ts`
- [x] T116 [P] [US4] Add `/test` audit view Playwright test in `tests/e2e/test-audit.spec.ts`

### Implementation for User Story 4

- [x] T117 [P] [US4] Implement commit, snapshot, head, PersonaDocument, and audit tables in `packages/db/src/schema/persona.ts`
- [x] T118 [US4] Implement persona version repositories in `packages/db/src/repositories/persona-repository.ts`
- [x] T119 [P] [US4] Implement snapshot builder in `packages/persona-core/src/snapshot/snapshot-builder.ts`
- [x] T120 [P] [US4] Implement PersonaDocument assembler in `packages/persona-core/src/snapshot/persona-document.ts`
- [x] T121 [P] [US4] Implement commit manifest and hash builder in `packages/persona-core/src/versioning/commit-manifest.ts`
- [x] T122 [US4] Implement atomic commit service in `packages/persona-core/src/versioning/commit-service.ts`
- [x] T123 [US4] Implement restore commit service in `packages/persona-core/src/versioning/restore-service.ts`
- [x] T124 [US4] Implement lifecycle display policy in `packages/persona-core/src/policies/lifecycle-display-policy.ts`
- [x] T125 [US4] Implement persona commit, head, history, restore, and document API routes in `apps/api/src/routes/persona.ts`
- [x] T126 [US4] Implement import, binding, evidence, and commit audit API routes in `apps/api/src/routes/audit.ts`
- [x] T127 [US4] Implement persona snapshot build worker job in `apps/worker/src/jobs/persona-snapshot-build.ts`
- [x] T128 [US4] Implement PersonaDocument build worker job in `apps/worker/src/jobs/persona-document-build.ts`
- [x] T129 [US4] Implement Persona Profile page with MUI tabs, chips, tables, empty states, and lifecycle-safe copy in `apps/web/app/persona/[personId]/page.tsx`
- [x] T130 [US4] Implement Evidence Drawer path Pattern -> ObservationRecord -> EvidenceRef -> EvidenceWindow -> source span -> quote in `apps/web/app/persona/[personId]/evidence-drawer.tsx`
- [x] T131 [US4] Implement Version History and Restore UI with MUI dialog and loading/error states in `apps/web/app/persona/[personId]/versions.tsx`
- [x] T132 [US4] Implement Correction UI that stores corrections as canonical messages in `apps/web/app/persona/[personId]/corrections.tsx`
- [x] T133 [US4] Implement `/test` audit navigation and panels in `apps/web/app/test/page.tsx`
- [x] T134 [US4] Add shared persona read-model UI components in `packages/ui/src/v8/persona-profile.tsx`
- [x] T135 [US4] Update module inventories for commit, document, audit, and UI work in `apps/api/README.md`, `apps/worker/README.md`, `apps/web/README.md`, `packages/db/README.md`, `packages/persona-core/README.md`, and `packages/ui/README.md`

**Checkpoint**: User Story 4 is complete when snapshot commits are immutable,
PersonaDocument reads are reproducible by commit id, and UI evidence traces
reach original quotes.

---

## Phase 7: User Story 5 - Answer With Evidence Boundaries (Priority: P4)

**Goal**: Answer user questions against a fixed personaCommitId using direct,
applied, bounded, or no_answer modes without exceeding available evidence.

**Independent Test**: Ask direct and applied questions against a fixed commit,
inspect AnswerTrace, move head with a new commit, and verify old answer traces
remain reproducible.

### Tests for User Story 5

- [x] T136 [P] [US5] Add PersonaAnswer and AnswerTrace contract tests in `tests/contract/persona-answer.contract.test.ts`
- [x] T137 [P] [US5] Add answer policy unit tests for direct, applied, bounded, and no_answer modes in `tests/unit/persona-answer-policy.test.ts`
- [x] T138 [P] [US5] Add answer reproducibility integration tests in `tests/integration/persona-answer-reproducibility.test.ts`
- [x] T139 [P] [US5] Add P0 boundary response API contract tests in `tests/contract/p0-boundary-response.contract.test.ts`
- [x] T140 [P] [US5] Add persona answer UI Playwright test in `tests/e2e/persona-answer.spec.ts`

### Implementation for User Story 5

- [x] T141 [P] [US5] Implement PersonaAnswer, AnswerTrace, and EvidenceGap tables in `packages/db/src/schema/answers.ts`
- [x] T142 [US5] Implement answer repositories in `packages/db/src/repositories/answer-repository.ts`
- [x] T143 [P] [US5] Implement evidence retrieval for answer context in `packages/persona-core/src/answer/evidence-retrieval.ts`
- [x] T144 [P] [US5] Implement answer mode policy in `packages/persona-core/src/answer/answer-policy.ts`
- [x] T145 [US5] Run provider availability checker from `scripts/check-provider-health.mjs` before editing provider-backed answer code in `packages/ai/src/v8/persona-answer.ts`
- [x] T146 [US5] Implement persona-grounded answer provider call and trace redaction in `packages/ai/src/v8/persona-answer.ts`
- [x] T147 [US5] Implement persona answer API routes and P0 boundary responses in `apps/api/src/routes/persona-answers.ts`
- [x] T148 [US5] Implement evaluation worker job for answer commit coverage in `apps/worker/src/jobs/evaluation.ts`
- [x] T149 [US5] Implement Persona Answer page with MUI question input, commit selector, answer mode badge, evidence gaps, and trace panel in `apps/web/app/persona/[personId]/answer/page.tsx`
- [x] T150 [US5] Add shared answer UI components in `packages/ui/src/v8/persona-answer.tsx`
- [x] T151 [US5] Update module inventories for answer work in `apps/api/README.md`, `apps/worker/README.md`, `apps/web/README.md`, `packages/ai/README.md`, `packages/db/README.md`, `packages/persona-core/README.md`, and `packages/ui/README.md`

**Checkpoint**: User Story 5 is complete when every saved answer pins a commit,
bounded/no_answer modes are first-class results, and old answer traces remain
readable after head moves.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Final validation, cleanup, docs alignment, and release readiness.

- [x] T152 [P] Run `pnpm lint` and record any required follow-up in `specs/001-evidence-grounded-persona-memory/quickstart.md`
- [x] T153 [P] Run `pnpm typecheck` and record any required follow-up in `specs/001-evidence-grounded-persona-memory/quickstart.md`
- [x] T154 [P] Run `pnpm test` and record any required follow-up in `specs/001-evidence-grounded-persona-memory/quickstart.md`
- [x] T155 [P] Run `pnpm test:e2e` and record any required follow-up in `specs/001-evidence-grounded-persona-memory/quickstart.md`
- [x] T156 Search for legacy product terms and remove unsupported runtime references in `apps/api/src/app.ts`, `apps/web/app/page.tsx`, `packages/contracts/src/index.ts`, and `tests/README.md`
- [x] T157 Remove unused dependencies, exports, and path aliases after cleanup in `package.json`, `pnpm-workspace.yaml`, and `tsconfig.base.json`
- [x] T158 Verify module inventories in `apps/api/README.md`, `apps/web/README.md`, `apps/worker/README.md`, `packages/ai/README.md`, `packages/contracts/README.md`, `packages/db/README.md`, `packages/persona-core/README.md`, and `packages/ui/README.md`
- [x] T159 Update roadmap completion notes and accepted exceptions in `specs/001-evidence-grounded-persona-memory/quickstart.md`
- [x] T160 Run final `git diff --check` and record any required follow-up in `specs/001-evidence-grounded-persona-memory/tasks.md`

Phase 8 validation note, 2026-06-27: final `git diff --check` passed; no
whitespace follow-up is required.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 Setup**: No dependencies.
- **Phase 2 Foundational**: Depends on Phase 1. Blocks all user stories.
- **Phase 3 US1**: Depends on Phase 2. This is the MVP scope.
- **Phase 4 US2**: Depends on Phase 2 and consumes US1 contracts.
- **Phase 5 US3**: Depends on US1 contracts and can use US2 fixtures or seeded canonical timelines.
- **Phase 6 US4**: Depends on US3 validated observations and aggregation fixtures.
- **Phase 7 US5**: Depends on US4 PersonaDocument and commit read models.
- **Phase 8 Polish**: Depends on all desired user stories for the selected release.

### User Story Dependencies

- **US1 (P1)**: Start after Foundational; no dependency on other user stories.
- **US2 (P1)**: Start after Foundational; depends on US1 schemas for runtime consumption.
- **US3 (P2)**: Start after US1 and can proceed with fixture canonical timelines before US2 UI is complete.
- **US4 (P3)**: Start after US3 produces validated observation fixtures.
- **US5 (P4)**: Start after US4 exposes commit-pinned PersonaDocument reads.

### Within Each User Story

- Write and run tests first; they should fail before implementation.
- Implement schemas before repositories and services.
- Implement repositories before API routes and worker jobs.
- Implement core policies before UI consumption.
- Update module README inventories in the same story phase.

---

## Parallel Opportunities

- Setup reference and fixture tasks T002-T010 can run in parallel.
- Foundational schema and contract tasks T014-T016 can run in parallel after T012 is in place.
- US1 contract tests T027-T031 and schema files T032-T037 can run in parallel.
- US2 parser tests T044-T047, API contract tests T048-T049, and Playwright tests T051-T052 can be written in parallel.
- US3 evidence, provider, aggregation, and audit tests T070-T081 can be written in parallel.
- US4 commit, restore, document, lifecycle, and UI tests T109-T116 can be written in parallel.
- US5 contract, policy, reproducibility, boundary, and UI tests T136-T140 can be written in parallel.

---

## Parallel Example: User Story 1

```bash
Task: "T027 [P] [US1] Add ISO date and source contract tests in tests/contract/v8-source.contract.test.ts"
Task: "T028 [P] [US1] Add identity and binding policy contract tests in tests/contract/v8-identity.contract.test.ts"
Task: "T029 [P] [US1] Add provider schema rejection tests in tests/contract/v8-provider.contract.test.ts"
Task: "T032 [P] [US1] Implement source schemas in packages/contracts/src/v8/source.ts"
Task: "T033 [P] [US1] Implement identity schemas in packages/contracts/src/v8/identity.ts"
```

## Parallel Example: User Story 2

```bash
Task: "T044 [P] [US2] Add Feishu parser fixture tests in tests/unit/import-feishu-parser.test.ts"
Task: "T048 [P] [US2] Add import API contract tests in tests/contract/import-api.contract.test.ts"
Task: "T053 [P] [US2] Implement source tables in packages/db/src/schema/import.ts"
Task: "T054 [P] [US2] Implement identity tables in packages/db/src/schema/identity.ts"
```

## Parallel Example: User Story 3

```bash
Task: "T070 [P] [US3] Add deterministic EvidenceWindow tests in tests/unit/evidence-window-builder.test.ts"
Task: "T071 [P] [US3] Add provider output schema tests in tests/contract/provider-output.contract.test.ts"
Task: "T085 [P] [US3] Implement deterministic window builder in packages/persona-core/src/evidence/window-builder.ts"
Task: "T100 [P] [US3] Implement CoreProfile aggregation policy in packages/persona-core/src/aggregation/core-profile.ts"
```

## Parallel Example: User Story 4

```bash
Task: "T109 [P] [US4] Add commit atomicity and PersonaHead tests in tests/integration/persona-commit-atomicity.test.ts"
Task: "T111 [P] [US4] Add PersonaDocument read reproducibility tests in tests/integration/persona-document-read.test.ts"
Task: "T119 [P] [US4] Implement snapshot builder in packages/persona-core/src/snapshot/snapshot-builder.ts"
Task: "T121 [P] [US4] Implement commit manifest and hash builder in packages/persona-core/src/versioning/commit-manifest.ts"
```

## Parallel Example: User Story 5

```bash
Task: "T136 [P] [US5] Add PersonaAnswer and AnswerTrace contract tests in tests/contract/persona-answer.contract.test.ts"
Task: "T137 [P] [US5] Add answer policy unit tests in tests/unit/persona-answer-policy.test.ts"
Task: "T143 [P] [US5] Implement evidence retrieval for answer context in packages/persona-core/src/answer/evidence-retrieval.ts"
Task: "T144 [P] [US5] Implement answer mode policy in packages/persona-core/src/answer/answer-policy.ts"
```

---

## Implementation Strategy

### MVP First: User Story 1 Only

1. Complete Phase 1 Setup.
2. Complete Phase 2 Foundational, including the external provider availability
   gate.
3. Complete Phase 3 US1 contract freeze and quality gates.
4. Stop and validate `pnpm test -- tests/contract tests/unit/v8-contracts.test.ts`.
5. Demo the frozen DTO and policy surface before runtime modules consume it.

### Incremental Delivery

1. Setup + Foundational -> v8 implementation runway is ready.
2. US1 -> frozen contracts and guard policies.
3. US2 -> import, canonical timeline, binding, and lens.
4. US3 -> evidence windows, provider proposals, validation, indexing, and
   aggregation.
5. US4 -> immutable commits, PersonaDocument, profile UI, evidence drawer, and
   audit views.
6. US5 -> commit-pinned persona answers and release hardening.

### Parallel Team Strategy

1. One person owns contract/schema files in `packages/contracts/`.
2. One person owns core policies and deterministic transformations in
   `packages/persona-core/`.
3. One person owns persistence in `packages/db/`.
4. One person owns routes and jobs in `apps/api/` and `apps/worker/`.
5. One person owns MUI UI surfaces in `apps/web/` and `packages/ui/`.
6. Each owner updates the module README for changed files before marking a task
   complete.
