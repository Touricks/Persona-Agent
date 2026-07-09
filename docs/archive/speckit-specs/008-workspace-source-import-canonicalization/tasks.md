# Tasks: Workspace, Source Import, and Canonicalization

**Input**: Design documents from `specs/008-workspace-source-import-canonicalization/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`, `docs/persona_memory_v10/product/PRD_v10.md`, `docs/persona_memory_v10/architecture/05-profile-build-workflow.md`, `docs/persona_memory_v10/architecture/02-persistence-postgres.md`, and `docs/reference/input_example/feishu_input.txt`

**Tests**: Parser unit tests, API injection tests with isolated Postgres schema and local ArtifactStore, contract parser tests, DB migration/parity checks, root quality gates.

## Phase 1: Setup and Spec Package

- [x] T001 [P] Create `specs/008-workspace-source-import-canonicalization/spec.md`
- [x] T002 [P] Create `specs/008-workspace-source-import-canonicalization/plan.md`
- [x] T003 [P] Create `specs/008-workspace-source-import-canonicalization/data-model.md`
- [x] T004 Confirm preflight state for Postgres, Redis, MinIO, package install, baseline typecheck/test/lint, and `git diff --check`

## Phase 2: Foundational Contracts and Pure Normalization

- [x] T005 [P] Add import, canonical message, quality, and workspace DTO schemas in `packages/contracts/src/source-role.ts`
- [x] T006 [P] Extend DTO ownership metadata in `packages/contracts/src/gate-metadata.ts`
- [x] T007 [P] Add Feishu text and canonical JSONL normalizer in `packages/persona-core/src/source-import.ts`
- [x] T008 [P] Export normalizer from `packages/persona-core/src/index.ts`
- [x] T009 [P] Add parser coverage in `packages/persona-core/src/source-import.test.ts`
- [x] T010 Extend contract coverage in `packages/contracts/src/contracts.test.ts`

## Phase 3: User Story 1 - Create a Workspace (Priority: P1)

**Goal**: API consumers can create a durable workspace tenant boundary.

**Independent Test**: API injection creates a workspace and repository read verifies the row.

- [x] T011 [US1] Add `SourceImportRepository.createWorkspace` and workspace read support in `packages/db/src/source-import-repository.ts`
- [x] T012 [US1] Export repository from `packages/db/src/index.ts` and `packages/db/package.json`
- [x] T013 [US1] Add workspace API service logic in `apps/api/src/source-import-service.ts`
- [x] T014 [US1] Add `POST /api/workspaces` in `apps/api/src/routes/workspaces.ts`
- [x] T015 [US1] Register workspace routes in `apps/api/src/app.ts`
- [x] T016 [US1] Add workspace creation integration coverage in `apps/api/src/api.test.ts`

## Phase 4: User Story 2 - Import a Feishu Transcript Source (Priority: P1)

**Goal**: API consumers can upload a Feishu transcript and receive persisted source, speaker, canonical message, artifact, and import-quality records.

**Independent Test**: API injection imports `docs/reference/input_example/feishu_input.txt`, then verifies DB rows and local artifact bytes.

- [x] T017 [US2] Add transactional source import persistence in `packages/db/src/source-import-repository.ts`
- [x] T018 [US2] Add isolated-schema repository tests in `packages/db/src/source-import-repository.test.ts`
- [x] T019 [US2] Add artifact-backed import orchestration in `apps/api/src/source-import-service.ts`
- [x] T020 [US2] Add `POST /api/workspaces/:workspaceId/sources` in `apps/api/src/routes/workspaces.ts`
- [x] T021 [US2] Add Feishu import API coverage in `apps/api/src/api.test.ts`

## Phase 5: User Story 3 - Import Canonical JSONL (Priority: P2)

**Goal**: API consumers can import canonical JSONL through the same durable source boundary.

**Independent Test**: Parser and API tests prove valid JSONL persists and malformed JSONL is rejected without partial DB rows.

- [x] T022 [US3] Add canonical JSONL parser coverage in `packages/persona-core/src/source-import.test.ts`
- [x] T023 [US3] Add malformed-source API rejection coverage in `apps/api/src/api.test.ts`

## Phase 6: Documentation and Validation

- [x] T024 [P] Update `packages/persona-core/README.md`
- [x] T025 [P] Update `packages/contracts/README.md`
- [x] T026 [P] Update `packages/db/README.md`
- [x] T027 [P] Update `apps/api/README.md`
- [x] T028 Add task summary at `docs/logs/task_summary/008-workspace-source-import-canonicalization.md`
- [x] T029 Run scans for `/test`, manual DTO builders, and disallowed implementation markers in touched implementation files
- [x] T030 Run `pnpm contracts:check`, `pnpm --filter @persona-memory/persona-core test`, `pnpm db:check`, `pnpm api:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`

## Dependencies

- T005-T010 block API and repository work because DTOs and parser outputs define the route and persistence boundary.
- T011-T016 deliver workspace creation before source imports can be accepted.
- T017-T021 depend on the parser, ArtifactStore, and repository transaction support.
- T022-T023 reuse the same source route after Feishu import is implemented.
- T024-T030 must run after touched module code is complete.
