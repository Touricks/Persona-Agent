# Tasks: Debug Workspace Directory Configuration

**Input**: Design documents from `specs/008-workspace-parent-config/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Required by FR-015. Test tasks are listed before implementation tasks for each story.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested independently.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Create the local workspace package skeleton and root project references needed by all stories.

- [X] T001 Create `packages/local-workspace/package.json` with workspace metadata, ESM entrypoint, build script, and TypeScript dependency wiring
- [X] T002 Create `packages/local-workspace/tsconfig.json` referencing the root TypeScript base configuration
- [X] T003 Create `packages/local-workspace/src/index.ts` export surface for config, paths, manifest, project-document, redaction, and readiness helpers
- [X] T004 Update root `tsconfig.json` to reference `packages/local-workspace`
- [X] T005 Add `@persona-agent/local-workspace` workspace dependency to `apps/api/package.json`
- [X] T006 Add `@persona-agent/local-workspace` workspace dependency to `apps/worker/package.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Define shared filesystem primitives, redaction behavior, and implementation gates before any user story code.

**Critical**: No user story work can begin until this phase is complete.

- [X] T007 Inspect active `.env` and `.env.local` provider variables and confirm this slice does not touch provider-backed behavior before implementing code
- [X] T008 [P] Create red failing config tests for `PERSONA_PROJECT_WORKSPACE_DIR` env/default resolution in `tests/unit/project-workspace-config.test.ts`
- [X] T009 [P] Create red failing path tests for `.person` directory preparation and invalid path handling in `tests/unit/project-workspace-paths.test.ts`
- [X] T010 [P] Create red failing manifest tests for compatible reuse and malformed/incompatible rejection in `tests/unit/project-workspace-manifest.test.ts`
- [X] T011 [P] Create red failing redaction tests for secret-like keys in `tests/unit/project-workspace-redaction.test.ts`
- [X] T012 Implement project workspace configuration resolution in `packages/local-workspace/src/config.ts`
- [X] T013 Implement recursive local debug redaction in `packages/local-workspace/src/redaction.ts`
- [X] T014 Implement `.person` path preparation and safe directory checks in `packages/local-workspace/src/paths.ts`
- [X] T015 Implement `.person/manifest.json` create/read/compatibility validation in `packages/local-workspace/src/manifest.ts`

**Checkpoint**: Local workspace package foundation is ready for story implementation.

---

## Phase 3: User Story 1 - Configure Debug Workspace Address (Priority: P1) MVP

**Goal**: Users can configure the debug workspace directory and get `.person/` under the configured or default location.

**Independent Test**: Set `PERSONA_PROJECT_WORKSPACE_DIR`, prepare the workspace, and verify `.person/manifest.json` is created directly under the configured directory; unset it and verify default `tmp/person-workspace`.

### Tests for User Story 1

- [X] T016 [P] [US1] Create red failing file contract test for custom/default workspace directory behavior in `tests/contract/project-workspace-file-contract.test.ts`
- [X] T017 [P] [US1] Create red failing runtime integration test for API and worker env resolution in `tests/integration/project-workspace-runtime.integration.test.ts`

### Implementation for User Story 1

- [X] T018 [US1] Implement project workspace preparation orchestration in `packages/local-workspace/src/project-document.ts`
- [X] T019 [US1] Export config, path, manifest, redaction, and project-document helpers from `packages/local-workspace/src/index.ts`
- [X] T020 [US1] Integrate `readProjectWorkspaceConfig` into `apps/api/src/env.ts`
- [X] T021 [US1] Integrate `readProjectWorkspaceConfig` into `apps/worker/src/env.ts`
- [X] T022 [US1] Add package reference for `packages/local-workspace` to API and worker TypeScript project dependencies if required in `apps/api/tsconfig.json` and `apps/worker/tsconfig.json`

**Checkpoint**: User Story 1 is independently functional and testable.

---

## Phase 4: User Story 2 - Inspect `.person/` Project Documents (Priority: P2)

**Goal**: Maintainers can inspect `.person/` and find redacted project documents plus a manifest.

**Independent Test**: Write two project documents with secret-like fields, inspect `.person/documents/`, and verify document JSON files plus manifest are present and redacted.

### Tests for User Story 2

- [X] T023 [P] [US2] Extend file contract test for project document JSON shape and secret exclusion in `tests/contract/project-workspace-file-contract.test.ts`
- [X] T024 [P] [US2] Extend runtime integration test for multiple document writes preserving previous files in `tests/integration/project-workspace-runtime.integration.test.ts`

### Implementation for User Story 2

- [X] T025 [US2] Implement complete JSON project document writes under `.person/documents/` in `packages/local-workspace/src/project-document.ts`
- [X] T026 [US2] Update manifest document counts after project document writes in `packages/local-workspace/src/manifest.ts`
- [X] T027 [US2] Ensure document ids are path-safe and collision-resistant in `packages/local-workspace/src/project-document.ts`

**Checkpoint**: User Story 2 is independently functional and testable.

---

## Phase 5: User Story 3 - Keep Debug Files Separate From Product Evidence (Priority: P3)

**Goal**: `.person/` debug files remain separate from `.persona/` trace files and from PRD v8 formal product state.

**Independent Test**: Enable both `.persona` trace config and `.person` project workspace config, inspect readiness and filesystem outputs, and verify they are separate with no provider/evidence state substitution.

### Tests for User Story 3

- [X] T028 [P] [US3] Create red failing readiness contract test for `dependencies.projectWorkspace` diagnostics in `tests/contract/project-workspace-readiness.contract.test.ts`
- [X] T029 [P] [US3] Extend runtime integration test for `.person` and `.persona` separation in `tests/integration/project-workspace-runtime.integration.test.ts`

### Implementation for User Story 3

- [X] T030 [US3] Implement project workspace readiness profile helper in `packages/local-workspace/src/readiness.ts`
- [X] T031 [US3] Add `projectWorkspace` readiness diagnostics to default readiness in `apps/api/src/app.ts`
- [X] T032 [US3] Add startup log fields for project workspace diagnostics in `apps/api/src/server.ts`
- [X] T033 [US3] Ensure worker env exposes project workspace config without changing provider/queue behavior in `apps/worker/src/env.ts`

**Checkpoint**: User Story 3 is independently functional and product runtime semantics are unchanged.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, inventory updates, and final validation.

- [X] T034 Update module inventory and behavior documentation in `packages/local-workspace/README.md`
- [X] T035 Update API module inventory and readiness behavior in `apps/api/README.md`
- [X] T036 Update worker module inventory and env behavior in `apps/worker/README.md`
- [X] T037 Update test inventory for project workspace tests in `tests/README.md`
- [X] T038 Update quickstart or root local development docs with `PERSONA_PROJECT_WORKSPACE_DIR` usage in `specs/008-workspace-parent-config/quickstart.md`
- [X] T039 Run targeted tests for project workspace contract/unit/integration files and fix any failures
- [X] T040 Run full validation: `pnpm typecheck`, `pnpm test`, `pnpm lint`, `git diff --check`, and implementation wording scan over `apps` and `packages`
- [X] T041 Review implemented behavior against `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, and `specs/008-workspace-parent-config/spec.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 Setup**: No dependencies.
- **Phase 2 Foundational**: Depends on Phase 1.
- **Phase 3 US1**: Depends on Phase 2 and delivers MVP.
- **Phase 4 US2**: Depends on Phase 2; implementation builds on the writer from US1.
- **Phase 5 US3**: Depends on Phase 2; readiness integration can proceed after config helpers exist.
- **Phase 6 Polish**: Depends on selected user stories being complete.

### User Story Dependencies

- **US1 (P1)**: No story dependency after foundation.
- **US2 (P2)**: Depends on US1 writer preparation because it writes documents under prepared `.person/`.
- **US3 (P3)**: Can start after foundation but should be validated after US1 so readiness reports a meaningful effective directory.

### Parallel Opportunities

- T008, T009, T010, and T011 can run in parallel.
- T016 and T017 can run in parallel after foundation.
- T023 and T024 can run in parallel after US1.
- T028 and T029 can run in parallel after foundation.
- README updates T034 through T037 can run in parallel after implementation.

## Parallel Example: User Story 1

```bash
Task: "Create red failing file contract test for custom/default workspace directory behavior in tests/contract/project-workspace-file-contract.test.ts"
Task: "Create red failing runtime integration test for API and worker env resolution in tests/integration/project-workspace-runtime.integration.test.ts"
```

## Implementation Strategy

### MVP First

1. Complete Phase 1 and Phase 2.
2. Complete Phase 3 (US1).
3. Run `tests/unit/project-workspace-*.test.ts`, `tests/contract/project-workspace-file-contract.test.ts`, and `tests/integration/project-workspace-runtime.integration.test.ts`.
4. Validate that `PERSONA_PROJECT_WORKSPACE_DIR` creates `.person/` at the configured path and default falls back to `tmp/person-workspace`.

### Incremental Delivery

1. US1: configuration and `.person/` preparation.
2. US2: inspectable redacted project document files.
3. US3: readiness diagnostics and separation from `.persona` / product state.
4. Polish: README inventories and full validation.

### Validation Gates

- Tests must be written before implementation for each story.
- Every changed module under `apps/*` or `packages/*` must have README inventory updates.
- No provider-backed code path should change; if it does, run `pnpm check:provider` before continuing.
- Final implementation must have no TODO/FIXME/stub/placeholder implementation left under `apps` or `packages`.
