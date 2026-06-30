# Tasks: Role Registry and Per-Source Speaker Binding

**Input**: Design documents from `specs/009-role-registry-speaker-binding/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`, `docs/persona_memory_v10/product/PRD_v10.md`, `docs/persona_memory_v10/architecture/01-contracts-dto.md`, and `docs/persona_memory_v10/architecture/02-persistence-postgres.md`

**Tests**: Contract parser tests, repository tests with isolated Postgres schema, API injection tests with Task 8 source import fixture, root validation gates.

## Phase 1: Setup and Spec Package

- [x] T001 [P] Create `specs/009-role-registry-speaker-binding/spec.md`
- [x] T002 [P] Create `specs/009-role-registry-speaker-binding/plan.md`
- [x] T003 [P] Create `specs/009-role-registry-speaker-binding/data-model.md`
- [x] T004 Confirm Task 9 preflight reuses healthy Postgres and Task 8 green source import checks

## Phase 2: Foundational Contracts

- [x] T005 [P] Add role request/response and speaker binding request/response DTO schemas in `packages/contracts/src/source-role.ts`
- [x] T006 [P] Extend DTO ownership metadata in `packages/contracts/src/gate-metadata.ts`
- [x] T007 Extend contract parser coverage in `packages/contracts/src/contracts.test.ts`

## Phase 3: User Story 1 - Manage Workspace Roles (Priority: P1)

**Goal**: API consumers can create, list, and update workspace roles with target/context/other class.

**Independent Test**: API integration creates a role, lists it, updates class, and verifies durable row state.

- [x] T008 [US1] Add `RoleRepository` role create/list/update methods in `packages/db/src/role-repository.ts`
- [x] T009 [US1] Export role repository from `packages/db/src/index.ts` and `packages/db/package.json`
- [x] T010 [US1] Add role repository tests in `packages/db/src/role-repository.test.ts`
- [x] T011 [US1] Add role API service logic in `apps/api/src/role-binding-service.ts`
- [x] T012 [US1] Add role routes in `apps/api/src/routes/roles.ts`
- [x] T013 [US1] Register role routes in `apps/api/src/app.ts`
- [x] T014 [US1] Add role API integration coverage in `apps/api/src/api.test.ts`

## Phase 4: User Story 2 - Bind Source Speaker to Existing Role (Priority: P1)

**Goal**: API consumers can bind source-local speaker labels to stable workspace roles.

**Independent Test**: API integration imports a source, creates a role, binds a source speaker, and verifies confirmed binding.

- [x] T015 [US2] Add source speaker and binding read methods in `packages/db/src/role-repository.ts`
- [x] T016 [US2] Add transactional existing-role binding confirmation in `packages/db/src/role-repository.ts`
- [x] T017 [US2] Add existing-role binding repository coverage in `packages/db/src/role-repository.test.ts`
- [x] T018 [US2] Add source speaker list and bind-existing API service logic in `apps/api/src/role-binding-service.ts`
- [x] T019 [US2] Add source speaker list and binding API routes in `apps/api/src/routes/roles.ts`
- [x] T020 [US2] Add bind-existing API integration coverage in `apps/api/src/api.test.ts`

## Phase 5: User Story 3 - Create Role During Binding or Mark Unknown/Ignore (Priority: P2)

**Goal**: API consumers can create a role atomically during binding or mark speakers unknown/ignored.

**Independent Test**: Repository and API tests prove create-new, unknown, and ignore actions.

- [x] T021 [US3] Add `create_new`, `unknown`, and `ignore` binding support in `packages/db/src/role-repository.ts`
- [x] T022 [US3] Add create-new/unknown/ignore repository coverage in `packages/db/src/role-repository.test.ts`
- [x] T023 [US3] Add create-new/unknown/ignore API service validation in `apps/api/src/role-binding-service.ts`
- [x] T024 [US3] Add create-new/unknown/ignore API coverage in `apps/api/src/api.test.ts`

## Phase 6: Documentation and Validation

- [x] T025 [P] Update `packages/contracts/README.md`
- [x] T026 [P] Update `packages/db/README.md`
- [x] T027 [P] Update `apps/api/README.md`
- [x] T028 Add task summary at `docs/logs/task_summary/009-role-registry-speaker-binding.md`
- [x] T029 Run scans for `/test`, manual DTO builders, provider calls, and disallowed implementation markers in touched implementation files
- [x] T030 Run `pnpm contracts:check`, `pnpm db:check`, `pnpm api:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`

## Dependencies

- T005-T007 block repository/API route typing.
- T008-T014 deliver role registry management before binding can reference roles.
- T015-T020 depend on existing source speaker rows from Task 8.
- T021-T024 extend binding actions after bind-existing is in place.
- T025-T030 must run after touched module code is complete.
