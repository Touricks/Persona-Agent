# Tasks: Profile Build Workflow Skeleton

**Input**: Design documents from `specs/010-profile-build-workflow-skeleton/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`, `docs/persona_memory_v10/architecture/05-profile-build-workflow.md`, and `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`

**Tests**: Contract parser tests, repository tests with isolated Postgres schema, API injection tests, worker handler tests, root validation gates.

## Phase 1: Setup and Spec Package

- [x] T001 [P] Create `specs/010-profile-build-workflow-skeleton/spec.md`
- [x] T002 [P] Create `specs/010-profile-build-workflow-skeleton/plan.md`
- [x] T003 [P] Create `specs/010-profile-build-workflow-skeleton/data-model.md`
- [x] T004 Confirm Task 10 preflight reuses healthy Postgres/Redis and Task 8/9 green checks

## Phase 2: Foundational Contracts

- [x] T005 [P] Add build run, step, toolcall, start request, and response DTO schemas in `packages/contracts/src/profile-build.ts`
- [x] T006 [P] Extend DTO ownership metadata in `packages/contracts/src/gate-metadata.ts`
- [x] T007 Extend contract parser coverage in `packages/contracts/src/contracts.test.ts`

## Phase 3: User Story 1 - Start a Durable Profile Build Run (Priority: P1)

**Goal**: API consumers can start a queued build run with durable outbox intent after source/binding/role readiness checks.

**Independent Test**: API integration imports source, binds speakers, creates classified roles, starts build, and verifies run/outbox response.

- [x] T008 [US1] Add `ProfileBuildRepository.startProfileBuild` transaction in `packages/db/src/profile-build-repository.ts`
- [x] T009 [US1] Validate source document readiness, confirmed speaker bindings, and target/context/other role class in `packages/db/src/profile-build-repository.ts`
- [x] T010 [US1] Export profile build repository from `packages/db/src/index.ts` and `packages/db/package.json`
- [x] T011 [US1] Add repository coverage for queued run, initial steps, and outbox row in `packages/db/src/profile-build-repository.test.ts`
- [x] T012 [US1] Add API service logic in `apps/api/src/profile-build-service.ts`
- [x] T013 [US1] Add `POST /api/workspaces/:workspaceId/profile-builds` in `apps/api/src/routes/profile-builds.ts`
- [x] T014 [US1] Register profile build routes in `apps/api/src/app.ts`
- [x] T015 [US1] Add API integration coverage in `apps/api/src/api.test.ts`

## Phase 4: User Story 2 - Worker Start Handler Skeleton (Priority: P1)

**Goal**: Worker handler idempotently marks a queued run running and records skeleton steps/tool calls.

**Independent Test**: Worker test invokes handler twice and verifies deterministic rows are not duplicated.

- [x] T016 [US2] Add repository method to mark profile build started and upsert workflow skeleton rows in `packages/db/src/profile-build-repository.ts`
- [x] T017 [US2] Add profile build worker handler in `apps/worker/src/profile-build-handler.ts`
- [x] T018 [US2] Export handler from `apps/worker/src/index.ts`
- [x] T019 [US2] Add worker handler idempotency coverage in `apps/worker/src/queue-runtime.test.ts`

## Phase 5: Documentation and Validation

- [x] T020 [P] Update `packages/contracts/README.md`
- [x] T021 [P] Update `packages/db/README.md`
- [x] T022 [P] Update `apps/api/README.md`
- [x] T023 [P] Update `apps/worker/README.md`
- [x] T024 Add task summary at `docs/logs/task_summary/010-profile-build-workflow-skeleton.md`
- [x] T025 Run scans for provider calls, PersonaVersionCommit/PersonaDocument/PersonaHead writes, `/test`, manual DTO builders, and disallowed implementation markers in touched implementation files
- [x] T026 Run `pnpm contracts:check`, `pnpm db:check`, `pnpm worker:check`, `pnpm api:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`

## Dependencies

- T005-T007 block repository/API response typing.
- T008-T015 deliver durable queued build start before worker start behavior.
- T016-T019 depend on queued run state and queue payload contracts.
- T020-T026 must run after touched module code is complete.
