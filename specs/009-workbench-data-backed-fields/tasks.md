# Tasks: Workbench Data-Backed Fields

**Input**: Design documents from `/specs/009-workbench-data-backed-fields/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/workbench-api.md, quickstart.md

**Tests**: Required by SC-001 through SC-005. Write contract/integration/browser tests before implementation tasks in each story.

**Organization**: Tasks are grouped by user story so US1 is independently shippable as the MVP.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm implementation gates and generated task scope before touching source code.

- [X] T001 Inspect active `.env` and `.env.local` provider variables without printing secrets and run `pnpm check:provider`
- [X] T002 Verify repository ignore/config coverage for Node, TypeScript, Docker, ESLint, Prettier, local runtime logs, and `.env*` in `.gitignore`, `.dockerignore`, `eslint.config.js`, and `.prettierignore`
- [X] T003 [P] Confirm MUI is already installed and no new frontend dependency is needed in `package.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Add shared contracts and API scaffolding that all user stories consume.

**Critical**: No user story work starts until these tasks are complete.

- [X] T004 [P] Add workbench contract schemas and exported types in `packages/contracts/src/v8/workbench-api.ts`
- [X] T005 Export workbench contracts from `packages/contracts/src/index.ts`
- [X] T006 [P] Add contract tests for workbench readiness, field bindings, evidence trace, and commit-run rejected manual fields in `tests/contract/workbench-api.contract.test.ts`
- [X] T007 [P] Add formal answer field-governance tests for the shared schema invariants in `tests/contract/workbench-field-governance.contract.test.ts`
- [X] T008 Create API workbench service skeleton with dependency interfaces in `apps/api/src/services/workbench-readiness.ts`
- [X] T009 Mount workbench routes from `apps/api/src/routes/workbench.ts` through `apps/api/src/app.ts`

**Checkpoint**: Shared workbench contracts and route boundaries exist.

---

## Phase 3: User Story 1 - Ask From A Data-Backed Persona (Priority: P1) MVP

**Goal**: Formal answer workbench exposes only the question as free custom input and resolves commit/version state from backend readiness.

**Independent Test**: Open `apps/web/app/persona/[personId]/answer/page.tsx` and verify only "Question" is a formal editable business text field; commit selection is backed by readiness `versions`; answer mode is output-only.

### Tests for User Story 1

- [X] T010 [P] [US1] Add API integration tests for answer readiness active-head, missing-document blocker, and version options in `tests/integration/workbench-readiness.test.ts`
- [X] T011 [P] [US1] Add browser test proving only the question field is editable on the formal answer page in `tests/e2e/workbench-answer-field-governance.spec.ts`

### Implementation for User Story 1

- [X] T012 [US1] Implement repository-backed readiness assembly for PersonaHead, commits, documents, blockers, editable fields, and answer defaults in `apps/api/src/services/workbench-readiness.ts`
- [X] T013 [US1] Implement `GET /api/workspaces/:workspaceId/workbench/personas/:personId/readiness` in `apps/api/src/routes/workbench.ts`
- [X] T014 [US1] Update formal answer page to load readiness, use MUI version selector, remove raw persona commit id input, and remove requested answer mode input in `apps/web/app/persona/[personId]/answer/page.tsx`
- [X] T015 [US1] Update answer submission to send question plus backend-selected commit and policy only in `apps/web/app/persona/[personId]/answer/page.tsx`

**Checkpoint**: US1 is independently usable and testable.

---

## Phase 4: User Story 2 - Build Persona State Through Modules, Not Browser DTO Assembly (Priority: P2)

**Goal**: Formal profile workbench shows module-backed readiness/status and no longer builds commit/evidence DTOs from browser form fields.

**Independent Test**: Open `apps/web/app/persona/[personId]/page.tsx` and confirm source hash, evidence ref, quote, source message, snapshot seeds, pipeline manifest, and browser-side commit/evidence builders are absent from the formal route.

### Tests for User Story 2

- [X] T016 [P] [US2] Add browser or source-governance test rejecting formal profile manual DTO builders in `tests/e2e/workbench-profile-field-governance.spec.ts`
- [X] T017 [P] [US2] Add contract/integration test for data-backed commit-run request rejection of manual DTO fields in `tests/integration/workbench-commit-run.test.ts`

### Implementation for User Story 2

- [X] T018 [US2] Implement readiness evidence/profile summary fields and read-only evidence trace response in `apps/api/src/services/workbench-readiness.ts`
- [X] T019 [US2] Implement `GET /api/workspaces/:workspaceId/workbench/personas/:personId/evidence-trace` and guarded `POST /api/workspaces/:workspaceId/workbench/personas/:personId/commit-runs` in `apps/api/src/routes/workbench.ts`
- [X] T020 [US2] Replace formal persona profile manual fields with MUI readiness/status panels and version actions in `apps/web/app/persona/[personId]/page.tsx`
- [X] T021 [US2] Remove formal browser-side `buildCommitBuildRequest` and `buildEvidenceTrace` helpers from `apps/web/app/persona/[personId]/page.tsx`
- [X] T022 [US2] Update evidence drawer integration to consume backend evidence trace data in `apps/web/app/persona/[personId]/evidence-drawer.tsx` and `apps/web/app/persona/[personId]/page.tsx`

**Checkpoint**: US2 profile route no longer synthesizes formal memory DTOs in the browser.

---

## Phase 5: User Story 3 - Preserve Test Audit Surfaces Without Confusing Them With Production Workbench (Priority: P3)

**Goal**: Manual DTO construction remains available only in `/test` or clearly labeled developer-audit surfaces.

**Independent Test**: `/test/evidence` still supports manual fixture inspection, while formal persona routes do not import test fixture builders or expose test-only fields.

### Tests for User Story 3

- [X] T023 [P] [US3] Add source-boundary test proving manual DTO builders are isolated to `/test` in `tests/unit/workbench-test-audit-boundary.test.ts`
- [X] T024 [P] [US3] Update existing test audit browser coverage to assert Test Audit labeling in `tests/e2e/test-audit.spec.ts`

### Implementation for User Story 3

- [X] T025 [US3] Keep manual candidate/timeline/provider fixture fields scoped and labeled in `apps/web/app/test/evidence/page.tsx`
- [X] T026 [US3] Document low-level workbench route and test-audit boundary in `apps/web/README.md` and `apps/api/README.md`

**Checkpoint**: US3 preserves developer audit value without leaking fixture controls into formal workbench.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Module README updates, final scans, and validation required by project governance.

- [X] T027 [P] Update contract module inventory for new workbench schemas in `packages/contracts/README.md`
- [X] T028 [P] Update API module inventory for workbench service/routes in `apps/api/README.md`
- [X] T029 [P] Update web module inventory for formal workbench changes and test audit boundary in `apps/web/README.md`
- [X] T030 [P] Update DB/persona-core README freshness notes if implementation touched their direct module files in `packages/db/README.md` and `packages/persona-core/README.md`
- [X] T031 Run `rg -n "Source hash|Evidence ref|Source message|Identity statement|Persona commit id|Answer mode" 'apps/web/app/persona'` and confirm formal-route matches are gone or read-only result labels
- [X] T032 Run `rg -n "buildCommitBuildRequest|buildEvidenceTrace|buildTimelineMessages|buildCandidateObservation|snapshotSeeds|pipelineManifest" 'apps/web/app/persona'` and confirm no formal-route manual DTO builders remain
- [X] T033 Run `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages` and explain any allowed test-only boundary matches
- [X] T034 Run `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
- [X] T035 Review implemented behavior against `docs/prd/PRD_v8.md` and `docs/prd/Appendix_v8.md` for answer pinning, evidence boundaries, provider constraints, and field ownership

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup; blocks all stories.
- **US1 (Phase 3)**: Depends on Foundational and is the MVP.
- **US2 (Phase 4)**: Depends on Foundational and may reuse US1 readiness code.
- **US3 (Phase 5)**: Depends on Foundational and can run after formal route boundaries are visible.
- **Polish (Phase 6)**: Depends on implemented stories.

### User Story Dependencies

- **US1**: Independent MVP after Foundational.
- **US2**: Can start after Foundational; sequencing after US1 is recommended because it extends readiness/evidence trace.
- **US3**: Can start after Foundational; final boundary tests depend on US1/US2 route changes.

### Parallel Opportunities

- T003 can run while T001-T002 are checked.
- T004, T006, T007, and T008 touch separate files and can be prepared in parallel after Setup.
- T010 and T011 can be written in parallel before US1 implementation.
- T016 and T017 can be written in parallel before US2 implementation.
- T023 and T024 can be written in parallel before US3 implementation.
- T027, T028, T029, and T030 can be updated in parallel after code changes settle.

## Parallel Example: US1

```text
Task: "T010 [P] [US1] Add API integration tests for answer readiness active-head, missing-document blocker, and version options in tests/integration/workbench-readiness.test.ts"
Task: "T011 [P] [US1] Add browser test proving only the question field is editable on the formal answer page in tests/e2e/workbench-answer-field-governance.spec.ts"
```

## Implementation Strategy

### MVP First

1. Complete Phase 1 and Phase 2.
2. Complete US1 only.
3. Validate that formal answer has one free custom input and data-backed commit selection.
4. Continue to US2/US3 once MVP is stable.

### Incremental Delivery

1. Contracts and route scaffolding.
2. US1 answer field governance.
3. US2 profile field governance.
4. US3 test audit isolation.
5. Cross-cutting README and validation gates.
