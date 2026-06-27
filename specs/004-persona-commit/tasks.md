# Tasks: Persona Commit Runtime

**Input**: Design documents from `specs/004-persona-commit/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`, `.specify/memory/constitution.md`

**Tests**: Required. `spec.md` and `quickstart.md` require TDD, so every user story starts with failing tests before implementation.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested independently after the foundational DB/runtime contract work is complete.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel because it touches different files and does not depend on incomplete tasks.
- **[Story]**: User story label, required only for user story phases.
- Every task includes an exact repository path.

## Phase 1: Setup

**Purpose**: Confirm the active feature and local DB-backed implementation preflight before changing code.

- [X] T001 Verify `specs/004-persona-commit/plan.md`, `specs/004-persona-commit/spec.md`, `.specify/feature.json`, and `AGENTS.md` all point to `004-persona-commit`.
- [X] T002 Inspect `.env`, `.env.local`, and `docker-compose.yml` for this repository's Postgres target before DB-backed implementation.
- [X] T003 Start or verify local Postgres using `docker-compose.yml` and record readiness against `packages/db/src/client.ts`.
- [X] T004 [P] Review `docs/core/architecture/domain_v1.md`, `docs/core/architecture/runtime_flow_v1.md`, and `docs/self-use/stage2_docs/persistence_design_v1.md` before editing commit runtime files.
- [X] T005 [P] Review current persona commit code in `apps/api/src/routes/persona.ts`, `packages/db/src/schema/persona.ts`, `packages/db/src/repositories/persona-repository.ts`, `packages/persona-core/src/versioning/commit-service.ts`, and `packages/persona-core/src/versioning/commit-manifest.ts`.

---

## Phase 2: Foundational

**Purpose**: Shared schema, fixtures, error contracts, and repository surfaces that block all user stories.

**Checkpoint**: No user story implementation starts until these tasks are complete.

- [X] T006 [P] Add shared persona commit DB test fixture builders in `tests/helpers/persona-commit-fixtures.ts`.
- [X] T007 [P] Add DB cleanup helpers for persona commit tables in `tests/helpers/persona-db-cleanup.ts`.
- [X] T008 [P] Add failing migration smoke coverage for commit/read-model tables in `tests/integration/persona-commit-migration.test.ts`.
- [X] T009 [P] Add failing contract coverage for commit route request and response schemas in `tests/contract/persona-commit-runtime.contract.test.ts`.
- [X] T010 [P] Add failing contract coverage for document read selectors and restore selectors in `tests/contract/persona-read-model.contract.test.ts`.
- [X] T011 Add unique constraints and indexes for `persona_repository_commits`, `persona_snapshots`, `persona_documents`, and `persona_heads` in `packages/db/src/schema/persona.ts`.
- [X] T012 Add commit/read-model table creation, constraints, and indexes to `packages/db/src/migrations.ts`.
- [X] T013 Update persona repository interfaces, error codes, and result types in `packages/db/src/repositories/persona-repository.ts`.
- [X] T014 [P] Add row-to-contract conversion helpers for commit, snapshot, head, and document rows in `packages/db/src/repositories/persona-row-mappers.ts`.
- [X] T015 Add persona repository exports in `packages/db/src/repositories/index.ts` and `packages/db/src/index.ts`.
- [X] T016 Update shared error schemas for persona commit persistence failures in `packages/contracts/src/v8/errors.ts` and `packages/contracts/src/shared/errors.ts`.
- [X] T017 Update persona API schemas for repository-backed commit, document, restore, and audit surfaces in `packages/contracts/src/v8/persona-api.ts`.
- [X] T018 Update tests inventory for new persona commit helpers and coverage in `tests/README.md`.

---

## Phase 3: User Story 1 - Finalize Persona Commit Atomically (Priority: P1)

**Goal**: Persist PersonaRepositoryCommit, PersonaSnapshot rows, PersonaDocument rows, and PersonaHead movement in one Postgres transaction.

**Independent Test**: A Postgres integration test injects a snapshot or document write failure and verifies the previous PersonaHead remains active with no partial commit visible.

### Tests for User Story 1

- [X] T019 [P] [US1] Add failing atomic rollback integration test in `tests/integration/persona-commit-atomicity.test.ts`.
- [X] T020 [P] [US1] Add failing successful atomic commit integration test in `tests/integration/persona-commit-atomicity.test.ts`.
- [X] T021 [P] [US1] Add failing commit number monotonicity integration test in `tests/integration/persona-commit-monotonicity.test.ts`.
- [X] T022 [P] [US1] Add failing commit hash reproducibility unit test in `tests/unit/persona-commit-hash.test.ts`.
- [X] T023 [P] [US1] Add failing API persisted commit route test in `tests/contract/persona-api.contract.test.ts`.

### Implementation for User Story 1

- [X] T024 [US1] Update commit hash input to exclude volatile timestamps in `packages/persona-core/src/versioning/commit-manifest.ts`.
- [X] T025 [US1] Update commit candidate creation to accept repository-assigned commit number and deterministic hash inputs in `packages/persona-core/src/versioning/commit-service.ts`.
- [X] T026 [US1] Add PersonaDocument candidate assembly for each snapshot during commit finalization in `packages/persona-core/src/snapshot/persona-document.ts`.
- [X] T027 [US1] Implement `PostgresPersonaRepository.saveCommitAtomic` transaction in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T028 [US1] Implement commit number allocation from durable workspace state in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T029 [US1] Implement head compatibility checks and head update inside `saveCommitAtomic` in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T030 [US1] Implement idempotent replay by `(workspaceId, commitHash)` in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T031 [US1] Map transaction, uniqueness, invalid reference, and DB dependency errors in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T032 [US1] Wire PersonaRepository creation into the API composition root in `apps/api/src/app.ts`.
- [X] T033 [US1] Replace route-local commit DTO synthesis with repository-backed commit finalization in `apps/api/src/routes/persona.ts`.
- [X] T034 [US1] Update persona snapshot worker dependencies to call repository-backed commit finalization in `apps/worker/src/jobs/persona-snapshot-build.ts`.
- [X] T035 [US1] Run targeted US1 tests in `tests/integration/persona-commit-atomicity.test.ts`, `tests/integration/persona-commit-monotonicity.test.ts`, `tests/unit/persona-commit-hash.test.ts`, and `tests/contract/persona-api.contract.test.ts`.

**Checkpoint**: User Story 1 is complete when commit success and rollback paths are both proven through Postgres and PersonaHead moves only after transaction success.

---

## Phase 4: User Story 2 - Read Commit-Pinned PersonaDocument (Priority: P1)

**Goal**: Read PersonaDocument from persisted commit-pinned rows by explicit personaCommitId or by resolving active PersonaHead through Postgres.

**Independent Test**: Create two commits, move head to the second, then read the first commit's PersonaDocument and verify the content is unchanged.

### Tests for User Story 2

- [X] T036 [P] [US2] Add failing historical PersonaDocument read reproducibility test in `tests/integration/persona-document-read.test.ts`.
- [X] T037 [P] [US2] Add failing active-head PersonaDocument resolution test in `tests/integration/persona-document-read.test.ts`.
- [X] T038 [P] [US2] Add failing missing-head and missing-document route error tests in `tests/contract/persona-api.contract.test.ts`.
- [X] T039 [P] [US2] Add failing answer commit-pinning boundary test in `tests/contract/persona-answer.contract.test.ts`.

### Implementation for User Story 2

- [X] T040 [US2] Implement `getDocument`, `getActiveDocument`, `getHead`, `getCommit`, and `getSnapshot` in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T041 [US2] Update PersonaDocument build request and response schemas to use `personId`, optional `personaCommitId`, and active-head selector in `packages/contracts/src/v8/persona-api.ts`.
- [X] T042 [US2] Replace request-local PersonaDocument assembly with persisted document reads in `apps/api/src/routes/persona.ts`.
- [X] T043 [US2] Add active-head document resolution and stable missing document errors in `apps/api/src/routes/persona.ts`.
- [X] T044 [US2] Update persona answer request schemas to require persisted commit selection instead of caller-supplied PersonaDocument JSON in `packages/contracts/src/v8/persona-answer-api.ts`.
- [X] T045 [US2] Update persona answer route to resolve PersonaDocument through PersonaRepository before answer policy runs in `apps/api/src/routes/persona-answers.ts`.
- [X] T046 [US2] Update answer retrieval inputs to preserve explicit personaCommitId from persisted PersonaDocument in `packages/persona-core/src/answer/evidence-retrieval.ts`.
- [X] T047 [US2] Update PersonaDocument worker job to load and save persisted commit-pinned rows through repository methods in `apps/worker/src/jobs/persona-document-build.ts`.
- [X] T048 [US2] Run targeted US2 tests in `tests/integration/persona-document-read.test.ts`, `tests/contract/persona-api.contract.test.ts`, and `tests/contract/persona-answer.contract.test.ts`.

**Checkpoint**: User Story 2 is complete when historical document reads stay stable after head movement and answer entrypoints no longer trust caller-supplied document bodies as final truth.

---

## Phase 5: User Story 3 - Restore Historical Commit As New Commit (Priority: P1)

**Goal**: Restore creates a new linear commit from persisted historical snapshots and preserves all historical rows.

**Independent Test**: Create commits A and B, restore A into C, verify C content matches A while A and B remain readable.

### Tests for User Story 3

- [X] T049 [P] [US3] Add failing persisted restore integration test in `tests/integration/persona-restore.test.ts`.
- [X] T050 [P] [US3] Add failing restore route selector contract test in `tests/contract/persona-api.contract.test.ts`.
- [X] T051 [P] [US3] Add failing restore invalid target and cross-workspace target tests in `tests/integration/persona-restore.test.ts`.
- [X] T052 [P] [US3] Add failing historical row preservation assertions in `tests/integration/persona-restore.test.ts`.

### Implementation for User Story 3

- [X] T053 [US3] Implement `listSnapshotsForCommit` and `restoreCommitSeed` in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T054 [US3] Update restore policy to accept persisted current and target commit seed data in `packages/persona-core/src/versioning/restore-service.ts`.
- [X] T055 [US3] Update restore request schema to use `targetCommitId`, optional `restoreReason`, and optional `correlationId` in `packages/contracts/src/v8/persona-api.ts`.
- [X] T056 [US3] Replace restore request DTO consumption with repository-loaded current head, current commit, target commit, and target snapshots in `apps/api/src/routes/persona.ts`.
- [X] T057 [US3] Persist restore commit snapshots, PersonaDocuments, and head movement through `saveCommitAtomic` in `apps/api/src/routes/persona.ts`.
- [X] T058 [US3] Return restore success response from persisted rows and include `restoredFromCommitId` audit context in `apps/api/src/routes/persona.ts`.
- [X] T059 [US3] Run targeted US3 tests in `tests/integration/persona-restore.test.ts` and `tests/contract/persona-api.contract.test.ts`.

**Checkpoint**: User Story 3 is complete when restore creates a new commit, moves head only after commit success, and leaves target plus intermediate history readable.

---

## Phase 6: User Story 4 - Audit Commit Manifests And No-Change Commits (Priority: P2)

**Goal**: Expose commit manifests, commit hash, number, snapshot refs, change summary, and explicit no-change commits through audit/version behavior.

**Independent Test**: Create a no-change commit, list commit audit data, and verify manifests and no-change summary are present without historical mutation.

### Tests for User Story 4

- [X] T060 [P] [US4] Add failing no-change commit integration test in `tests/integration/persona-no-change-commit.test.ts`.
- [X] T061 [P] [US4] Add failing commit audit route contract test in `tests/contract/persona-audit.contract.test.ts`.
- [X] T062 [P] [US4] Add failing commit history ordering test in `tests/integration/persona-commit-history.test.ts`.
- [X] T063 [P] [US4] Add failing audit redaction and no raw SQL error test in `tests/contract/persona-audit.contract.test.ts`.

### Implementation for User Story 4

- [X] T064 [US4] Add no-change commit summary support to change summary construction in `packages/persona-core/src/versioning/commit-service.ts`.
- [X] T065 [US4] Add commit audit response schemas for manifests, snapshot refs, and change summary in `packages/contracts/src/v8/persona-api.ts`.
- [X] T066 [US4] Implement ordered `listCommits` and audit summary mapping in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T067 [US4] Expose persona commit audit data through the workspace audit route in `apps/api/src/routes/audit.ts`.
- [X] T068 [US4] Add commit history response behavior to persona routes when version history requests are routed through `apps/api/src/routes/persona.ts`.
- [X] T069 [US4] Ensure no-change commit writes explicit persisted snapshot/document/head audit state in `packages/db/src/repositories/postgres-persona-repository.ts`.
- [X] T070 [US4] Run targeted US4 tests in `tests/integration/persona-no-change-commit.test.ts`, `tests/integration/persona-commit-history.test.ts`, and `tests/contract/persona-audit.contract.test.ts`.

**Checkpoint**: User Story 4 is complete when commit audit can explain normal, restore, correction, and no-change commits through persisted manifests and summaries.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Module inventory, validation, and release hygiene across all completed stories.

- [X] T071 [P] Update API module inventory for persona commit, document, restore, answer read, and audit route changes in `apps/api/README.md`.
- [X] T072 [P] Update worker module inventory for persona snapshot/document job changes in `apps/worker/README.md`.
- [X] T073 [P] Update contracts module inventory for persona API and answer API schema changes in `packages/contracts/README.md`.
- [X] T074 [P] Update DB module inventory for migrations, schema, repository, and row mapper changes in `packages/db/README.md`.
- [X] T075 [P] Update persona-core module inventory for commit manifest, commit service, restore service, and document assembly changes in `packages/persona-core/README.md`.
- [X] T076 [P] Update test inventory for persona commit runtime coverage in `tests/README.md`.
- [X] T077 Run `git diff --check` against changed files tracked by `git status --short --branch`.
- [X] T078 Run `pnpm typecheck` for TypeScript project references from `tsconfig.json`.
- [X] T079 Run `pnpm test` for the repository test suite configured in `package.json`.
- [X] T080 Run `pnpm lint` for source files configured in `package.json`.
- [X] T081 Run targeted persona commit/read-model tests listed in `specs/004-persona-commit/quickstart.md`.
- [X] T082 Run implementation-token scan from `specs/004-persona-commit/quickstart.md` over `apps/` and `packages/`.
- [X] T083 Verify no OpenAPI files were generated or changed for this slice in `contracts/openapi.yaml`.
- [X] T084 Document any accepted DB, Redis, or upstream aggregation blocker in `specs/004-persona-commit/quickstart.md`.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup and blocks all user stories.
- **US1 Atomic Commit (Phase 3)**: Depends on Foundational.
- **US2 Commit-Pinned Document (Phase 4)**: Depends on Foundational and benefits from US1 repository methods.
- **US3 Restore (Phase 5)**: Depends on US1 transaction behavior and US2 persisted document reads.
- **US4 Audit/No-Change (Phase 6)**: Depends on US1 commit persistence and can run after US1 if US2/US3 are not being changed in the same pass.
- **Polish (Phase 7)**: Depends on all completed user stories.

### User Story Dependencies

- **US1 (P1)**: MVP and first implementation target. No dependency on other user stories after Foundation.
- **US2 (P1)**: Requires repository read methods and commit-pinned document rows from US1.
- **US3 (P1)**: Requires restore seed loading from persisted commit/snapshot rows; implement after US1 and preferably after US2.
- **US4 (P2)**: Requires persisted commit history from US1; no-change behavior can be completed after atomic commit is available.

### Within Each User Story

- Write tests first and confirm they fail before implementation.
- Update contracts before route or repository consumers depend on changed shapes.
- Implement pure persona-core policy before repository orchestration if hash or candidate semantics changed.
- Implement repository methods before route or worker wiring.
- Run targeted tests for the story before moving to the next story.

---

## Parallel Execution Examples

### User Story 1

```bash
Task: "Add failing atomic rollback integration test in tests/integration/persona-commit-atomicity.test.ts"
Task: "Add failing commit number monotonicity integration test in tests/integration/persona-commit-monotonicity.test.ts"
Task: "Add failing commit hash reproducibility unit test in tests/unit/persona-commit-hash.test.ts"
```

### User Story 2

```bash
Task: "Add failing historical PersonaDocument read reproducibility test in tests/integration/persona-document-read.test.ts"
Task: "Add failing answer commit-pinning boundary test in tests/contract/persona-answer.contract.test.ts"
```

### User Story 3

```bash
Task: "Add failing persisted restore integration test in tests/integration/persona-restore.test.ts"
Task: "Add failing restore route selector contract test in tests/contract/persona-api.contract.test.ts"
```

### User Story 4

```bash
Task: "Add failing no-change commit integration test in tests/integration/persona-no-change-commit.test.ts"
Task: "Add failing commit audit route contract test in tests/contract/persona-audit.contract.test.ts"
```

---

## Implementation Strategy

### MVP First: US1 Only

1. Complete Phase 1 Setup.
2. Complete Phase 2 Foundation.
3. Complete Phase 3 US1.
4. Validate atomic success, rollback, monotonic commit number, reproducible hash, and persisted commit route behavior.
5. Stop before US2 if DB transaction behavior is not fully proven.

### Incremental Delivery

1. US1 establishes atomic commit/head movement.
2. US2 makes PersonaDocument and Answer entrypoints commit-pinned.
3. US3 adds restore as a new persisted commit.
4. US4 adds no-change and audit visibility.
5. Polish validates all module README inventories and command gates.

### Validation Gates

Before reporting implementation completion, run:

```bash
git status --short --branch
git diff --check
pnpm typecheck
pnpm test
pnpm lint
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

If answer/provider-backed code is touched beyond commit-pinned document resolution, also run `pnpm check:provider` before those edits and report the redacted provider result.
