# Tasks: PostgreSQL and Drizzle Foundation

**Input**: Design documents from `specs/003-postgres-drizzle/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`

**Tests**: Required by Task 3 acceptance: schema/migration parity, Postgres migration integration, representative constraints/comments/indexes, and purge coverage.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Phase 1: Setup

**Purpose**: Add database dependencies and root scripts.

- [X] T001 Add Drizzle/Postgres dependencies to `packages/db/package.json`
- [X] T002 Add `db:generate`, `db:migrate`, and `db:check` scripts to root `package.json`
- [X] T003 Create Drizzle config in `packages/db/drizzle.config.ts`

---

## Phase 2: Foundational

**Purpose**: Create test and migration/script surfaces before schema implementation.

- [X] T004 Create failing DB parity and migration tests in `packages/db/src/schema.test.ts`
- [X] T005 Create migration runner and check script skeletons in `packages/db/scripts/migrate.ts` and `packages/db/scripts/check.ts`
- [X] T006 Create initial migration journal in `packages/db/migrations/meta/_journal.json`

**Checkpoint**: Tests/checks should exist before schema implementation and fail until schema and migration are implemented.

---

## Phase 3: User Story 1 - Materialize Durable Product Tables (Priority: P1)

**Goal**: Define Drizzle schema and migration SQL for PersonaMemory v10 persistence tables.

**Independent Test**: `pnpm db:migrate` applies the SQL migration to local Postgres and migration tests verify representative tables, comments, indexes, and constraints.

### Implementation for User Story 1

- [X] T007 [US1] Implement Drizzle table schema in `packages/db/src/schema.ts`
- [X] T008 [US1] Implement initial SQL migration in `packages/db/migrations/0000_persona_memory_v10.sql`
- [X] T009 [US1] Export DB schema from `packages/db/src/index.ts`
- [X] T010 [US1] Verify representative database constraints in `packages/db/src/schema.test.ts`

**Checkpoint**: Migration applies and representative constraint/comment/index checks pass.

---

## Phase 4: User Story 2 - Keep Schema and Migration in Parity (Priority: P1)

**Goal**: Detect drift between Drizzle schema exports and SQL migration.

**Independent Test**: `pnpm db:check` compares exported table names to migration `CREATE TABLE` statements.

### Implementation for User Story 2

- [X] T011 [US2] Implement schema/migration parity helpers in `packages/db/scripts/check.ts`
- [X] T012 [US2] Add parity assertions in `packages/db/src/schema.test.ts`

**Checkpoint**: Parity checks pass.

---

## Phase 5: User Story 3 - Document Purge and Ownership Boundaries (Priority: P2)

**Goal**: Document purge coverage and package inventory for future repositories.

**Independent Test**: Purge coverage tests prove workspace-scoped product tables are registered.

### Implementation for User Story 3

- [X] T013 [US3] Implement purge coverage metadata in `packages/db/src/purge.ts`
- [X] T014 [US3] Add purge coverage assertions in `packages/db/src/schema.test.ts`
- [X] T015 [US3] Update `packages/db/README.md` with files, logic, dependencies, and consumers

**Checkpoint**: Purge metadata and README discipline pass.

---

## Phase 6: Polish & Validation

**Purpose**: Validate the full Task 3 slice and record completion.

- [X] T016 Run `pnpm install --frozen-lockfile`, `pnpm db:migrate`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
- [X] T017 Run implementation scans for TODO/FIXME/stub/placeholder/mock/fake/dummy, deprecated tables/DTOs, Redis-truth shortcuts, and direct BullMQ construction
- [X] T018 Write Task 3 summary in `docs/logs/task_summary/003-postgres-drizzle.md`
- [X] T019 Commit Task 3 changes after validation passes

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 Setup has no dependencies.
- Phase 2 Foundational depends on Phase 1.
- User Story 1 depends on Phase 2.
- User Story 2 depends on User Story 1 schema and migration files.
- User Story 3 depends on schema table inventory.
- Polish depends on all desired user stories being complete.

### User Story Dependencies

- **US1**: Can start after test and script surfaces exist.
- **US2**: Can start after schema and migration table inventory exists.
- **US3**: Can start after workspace-scoped table inventory exists.

### Parallel Opportunities

- Migration SQL and Drizzle schema can be drafted in parallel, but parity tests must reconcile them.
- README and purge metadata can be updated in parallel after table names are stable.

## Implementation Strategy

### MVP First

1. Add dependencies and DB scripts.
2. Write failing schema/migration tests.
3. Implement schema and migration until local Postgres migration applies.
4. Add parity and purge coverage checks.
5. Validate and commit.
