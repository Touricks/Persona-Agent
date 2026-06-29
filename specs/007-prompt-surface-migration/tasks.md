# Tasks: Prompt Surface Migration Governance

**Input**: Design documents from `/specs/007-prompt-surface-migration/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Included because the feature specification and plan require measurable quality gates, contract validation, provider boundary preservation, and replayability checks.

**Organization**: Tasks are grouped by user story so each story can be implemented and validated independently after the foundational governance types and fixtures exist.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare documentation, references, and repository locations for prompt migration governance work.

- [X] T001 Review `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, `docs/reference/README.md`, and `docs/reference/responseAPI_example/POST.md`; record the cited source list in `specs/007-prompt-surface-migration/implementation-notes.md`
- [X] T002 Create the governance artifact index and directory contract in `specs/007-prompt-surface-migration/governance/README.md`
- [X] T003 [P] Add current surface inventory notes for six active provider surfaces in `specs/007-prompt-surface-migration/governance/current-provider-surfaces.md`
- [X] T004 [P] Add external prompt workspace boundary notes in `specs/007-prompt-surface-migration/governance/external-workspace-boundary.md`
- [X] T005 [P] Add fixture data-handling rules in `specs/007-prompt-surface-migration/governance/fixture-data-handling.md`
- [X] T006 [P] Add rollback and replay terminology notes in `specs/007-prompt-surface-migration/governance/replay-rollback-glossary.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Establish shared validation and metadata primitives required before any user story work starts.

**CRITICAL**: No user story work can begin until this phase is complete.

- [X] T007 Run `pnpm check:provider` before provider-backed implementation work and record only redacted status in `specs/007-prompt-surface-migration/implementation-notes.md`
- [X] T008 [P] Add prompt migration governance type definitions for decisions, candidates, fixtures, evaluations, promotions, and manifests in `packages/provider-surface/src/migration-governance.ts`
- [X] T009 [P] Add prompt migration governance sample builders for tests in `tests/helpers/prompt-migration-governance.ts`
- [X] T010 [P] Add contract tests for migration decision, promotion record, and traceability manifest shapes in `tests/contract/prompt-migration-governance.contract.test.ts`
- [X] T011 [P] Add unit tests proving active provider surfaces can be enumerated for migration decisions in `tests/unit/prompt-migration-surface-inventory.test.ts`
- [X] T012 [P] Add unit tests proving mutable external aliases are rejected for production eligibility in `tests/unit/prompt-migration-alias-boundary.test.ts`
- [X] T013 Export prompt migration governance types from `packages/provider-surface/src/index.ts`
- [X] T014 Update provider-surface README inventory for new governance files in `packages/provider-surface/README.md`

**Checkpoint**: Foundation ready. User story implementation can now begin in parallel.

---

## Phase 3: User Story 1 - Decide The Migration Boundary (Priority: P1)

**Goal**: Every active provider-facing prompt surface has an explicit migration disposition and review rationale.

**Independent Test**: Review `specs/007-prompt-surface-migration/governance/migration-decisions/current-surfaces.json` and run the US1 tests to confirm all active surfaces have one disposition and required gate metadata.

### Tests for User Story 1

- [X] T015 [P] [US1] Add contract coverage for one decision record per active provider surface in `tests/contract/prompt-migration-decision-coverage.contract.test.ts`
- [X] T016 [P] [US1] Add unit coverage for decision state validation and reject/revisit rules in `tests/unit/prompt-migration-decision-validation.test.ts`

### Implementation for User Story 1

- [X] T017 [P] [US1] Create the current provider surface migration decision records in `specs/007-prompt-surface-migration/governance/migration-decisions/current-surfaces.json`
- [X] T018 [P] [US1] Document the no-migration decision path and revisit criteria in `specs/007-prompt-surface-migration/governance/migration-decisions/no-migration-policy.md`
- [X] T019 [US1] Implement decision record validation helpers in `packages/provider-surface/src/migration-governance.ts`
- [X] T020 [US1] Connect decision validation helpers to provider surface inventory checks in `tests/unit/prompt-migration-surface-inventory.test.ts`
- [X] T021 [US1] Update governance README with the migration decision workflow in `specs/007-prompt-surface-migration/governance/README.md`
- [X] T022 [US1] Update `specs/007-prompt-surface-migration/quickstart.md` with the exact US1 validation command sequence
- [X] T023 [US1] Run and record US1 validation results in `specs/007-prompt-surface-migration/implementation-notes.md`

**Checkpoint**: User Story 1 is independently testable. MVP scope is complete when every active provider surface has one valid migration disposition.

---

## Phase 4: User Story 2 - Experiment Without Production Drift (Priority: P2)

**Goal**: Prompt owners can run external prompt experiments against approved fixtures without changing production prompt identifiers or exposing raw conversation text.

**Independent Test**: Use the candidate and fixture records to prove an external experiment can be documented while production prompt ids remain local and unchanged.

### Tests for User Story 2

- [X] T024 [P] [US2] Add unit tests for synthetic, redacted, local-only, and prohibited-external fixture classifications in `tests/unit/prompt-migration-fixture-boundary.test.ts`
- [X] T025 [P] [US2] Add unit tests for prompt candidate status transitions and external-reference validation in `tests/unit/prompt-migration-candidate-validation.test.ts`
- [X] T026 [P] [US2] Add integration coverage proving candidate experiments do not mutate production provider-surface registry entries in `tests/integration/prompt-migration-no-production-drift.test.ts`

### Implementation for User Story 2

- [X] T027 [P] [US2] Create the approved fixture-set template in `specs/007-prompt-surface-migration/governance/fixture-sets/prompt-fixture-set-template.json`
- [X] T028 [P] [US2] Create the prompt candidate template in `specs/007-prompt-surface-migration/governance/candidates/prompt-candidate-template.json`
- [X] T029 [P] [US2] Create the prompt evaluation result template in `specs/007-prompt-surface-migration/governance/evaluations/prompt-evaluation-template.json`
- [X] T030 [US2] Implement fixture classification and candidate transition validation helpers in `packages/provider-surface/src/migration-governance.ts`
- [X] T031 [US2] Document the external experiment workflow in `specs/007-prompt-surface-migration/governance/external-workspace-boundary.md`
- [X] T032 [US2] Run and record US2 validation results in `specs/007-prompt-surface-migration/implementation-notes.md`

**Checkpoint**: User Story 2 is independently testable. External prompt experiments can be represented without changing runtime prompt selection.

---

## Phase 5: User Story 3 - Promote Approved Prompt Versions (Priority: P3)

**Goal**: Release owners can promote a tested prompt candidate with exact artifact references, traceability metadata, and rollback instructions.

**Independent Test**: Use the promotion and traceability records to prove a promoted candidate can be reviewed and rolled back without resolving mutable external tags.

### Tests for User Story 3

- [X] T033 [P] [US3] Add contract tests for promotion record completeness and rollback requirements in `tests/contract/prompt-promotion-record.contract.test.ts`
- [X] T034 [P] [US3] Add contract tests for traceability manifest replay rules in `tests/contract/prompt-traceability-manifest.contract.test.ts`
- [X] T035 [P] [US3] Add integration tests proving provider trace metadata can carry prompt promotion identity without secrets in `tests/integration/prompt-promotion-traceability.test.ts`

### Implementation for User Story 3

- [X] T036 [P] [US3] Create the prompt promotion record template in `specs/007-prompt-surface-migration/governance/promotions/prompt-promotion-template.json`
- [X] T037 [P] [US3] Create the traceability manifest template in `specs/007-prompt-surface-migration/governance/manifests/prompt-traceability-template.json`
- [X] T038 [US3] Implement promotion record and traceability manifest validation helpers in `packages/provider-surface/src/migration-governance.ts`
- [X] T039 [US3] Add optional promotion metadata fields to provider trace contract schemas in `packages/contracts/src/v8/evidence-api.ts`
- [X] T040 [US3] Preserve redaction and optional promotion metadata in provider trace builder code in `packages/ai/src/v8/provider-trace.ts`
- [X] T041 [US3] Run and record US3 validation results in `specs/007-prompt-surface-migration/implementation-notes.md`

**Checkpoint**: User Story 3 is independently testable. Approved prompt candidates can be promoted and traced without mutable external prompt aliases.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Validate the full prompt migration governance slice and update module inventories.

- [X] T042 [P] Update AI package README inventory for provider trace promotion metadata in `packages/ai/README.md`
- [X] T043 [P] Update contracts package README inventory for provider trace schema metadata in `packages/contracts/README.md`
- [X] T044 [P] Update tests README inventory for new prompt migration governance tests in `tests/README.md`
- [X] T045 Run quickstart validation scenarios and record outcomes in `specs/007-prompt-surface-migration/implementation-notes.md`
- [X] T046 Run `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`; record results in `specs/007-prompt-surface-migration/implementation-notes.md`
- [X] T047 Review implemented behavior against `docs/prd/PRD_v8.md` and `docs/prd/Appendix_v8.md`; record alignment notes in `specs/007-prompt-surface-migration/implementation-notes.md`
- [X] T048 Scan implementation files for TODO/FIXME/stub/placeholder/mock/fake/dummy and document any allowed test-only boundary mocks in `specs/007-prompt-surface-migration/implementation-notes.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup completion and blocks all user stories.
- **US1 (Phase 3)**: Depends on Foundational. Delivers MVP migration boundary decisions.
- **US2 (Phase 4)**: Depends on Foundational. Can run in parallel with US1 after shared validators exist, but should consume US1 decisions for real workflows.
- **US3 (Phase 5)**: Depends on Foundational and benefits from US1/US2 artifacts. Promotion work should not be marked complete until candidate and fixture validation rules exist.
- **Polish (Phase 6)**: Depends on selected user stories being complete.

### User Story Dependencies

- **User Story 1 (P1)**: Starts after Foundational; no dependency on US2 or US3.
- **User Story 2 (P2)**: Starts after Foundational; independently testable with candidate/fixture templates.
- **User Story 3 (P3)**: Starts after Foundational; independently testable with promotion/manifest templates, but production-ready promotion depends on US1 disposition and US2 evaluation evidence.

### Within Each User Story

- Tests first for the story.
- Governance artifact templates before validators that consume them.
- Validators before quickstart/implementation-note completion.
- README updates in Polish after module file changes are known.

## Parallel Opportunities

- Setup tasks T003-T006 can run in parallel after T001-T002.
- Foundational tests/helpers T008-T012 can run in parallel after setup.
- US1 test tasks T015-T016 and artifact tasks T017-T018 can run in parallel after Foundational.
- US2 test tasks T024-T026 and templates T027-T029 can run in parallel after Foundational.
- US3 test tasks T033-T035 and templates T036-T037 can run in parallel after Foundational.
- Polish README tasks T042-T044 can run in parallel after related implementation tasks complete.

## Parallel Example: User Story 1

```bash
Task: "Add contract coverage for one decision record per active provider surface in tests/contract/prompt-migration-decision-coverage.contract.test.ts"
Task: "Add unit coverage for decision state validation and reject/revisit rules in tests/unit/prompt-migration-decision-validation.test.ts"
Task: "Create the current provider surface migration decision records in specs/007-prompt-surface-migration/governance/migration-decisions/current-surfaces.json"
Task: "Document the no-migration decision path and revisit criteria in specs/007-prompt-surface-migration/governance/migration-decisions/no-migration-policy.md"
```

## Parallel Example: User Story 2

```bash
Task: "Add unit tests for synthetic, redacted, local-only, and prohibited-external fixture classifications in tests/unit/prompt-migration-fixture-boundary.test.ts"
Task: "Create the approved fixture-set template in specs/007-prompt-surface-migration/governance/fixture-sets/prompt-fixture-set-template.json"
Task: "Create the prompt candidate template in specs/007-prompt-surface-migration/governance/candidates/prompt-candidate-template.json"
Task: "Create the prompt evaluation result template in specs/007-prompt-surface-migration/governance/evaluations/prompt-evaluation-template.json"
```

## Parallel Example: User Story 3

```bash
Task: "Add contract tests for promotion record completeness and rollback requirements in tests/contract/prompt-promotion-record.contract.test.ts"
Task: "Add contract tests for traceability manifest replay rules in tests/contract/prompt-traceability-manifest.contract.test.ts"
Task: "Create the prompt promotion record template in specs/007-prompt-surface-migration/governance/promotions/prompt-promotion-template.json"
Task: "Create the traceability manifest template in specs/007-prompt-surface-migration/governance/manifests/prompt-traceability-template.json"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 setup.
2. Complete Phase 2 foundational validators and exports.
3. Complete Phase 3 US1 decision records and tests.
4. Stop and validate the migration boundary before adding experiment or promotion workflows.

### Incremental Delivery

1. US1: inventory and decide all active provider surfaces.
2. US2: add experiment artifacts and data-handling validation without production drift.
3. US3: add promotion/traceability records and optional provider trace metadata.
4. Polish: run full validation and README inventory updates.

### Parallel Team Strategy

1. One developer owns shared validators in `packages/provider-surface/src/migration-governance.ts`.
2. One developer owns contract/unit tests under `tests/contract/` and `tests/unit/`.
3. One developer owns governance JSON/Markdown artifacts under `specs/007-prompt-surface-migration/governance/`.
4. Provider trace metadata work in `packages/contracts/src/v8/evidence-api.ts` and `packages/ai/src/v8/provider-trace.ts` should be serialized to avoid schema drift.

## Notes

- [P] tasks use different files and can run in parallel when their phase dependencies are met.
- Story labels map to the user stories in [spec.md](./spec.md).
- Do not promote prompt candidates from mutable external tags alone.
- Do not introduce LangChain agent/tool-calling runtime behavior in this feature.
- Stop implementation if provider availability fails before runtime provider changes.
