# Feature Specification: PostgreSQL and Drizzle Foundation

**Feature Branch**: `003-postgres-drizzle`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 3: implement PostgreSQL + Drizzle foundation from `docs/persona_memory_v10/product/PRD_v10.md` and `docs/persona_memory_v10/architecture/02-persistence-postgres.md`.

## User Scenarios & Testing

### User Story 1 - Materialize Durable Product Tables (Priority: P1)

The runtime can create the PersonaMemory v10 PostgreSQL schema with Drizzle-owned table definitions and a migration SQL file, so later API, worker, and repository slices have durable product truth instead of in-memory shortcuts.

**Why this priority**: Every workflow after contracts depends on stable workspace, source, role, profile build, persona version, chat, trace, and outbox tables.

**Independent Test**: Migration tests apply the SQL migration to the local Postgres container and verify representative table existence, comments, indexes, and constraints.

**Acceptance Scenarios**:

1. **Given** the local Postgres container is healthy, **When** `pnpm db:migrate` runs, **Then** the v10 tables are created with comments and indexes.
2. **Given** invalid role class, reply status, or commit trigger data, **When** insertion is attempted in an integration check, **Then** the database rejects the row through constraints.

---

### User Story 2 - Keep Schema and Migration in Parity (Priority: P1)

Engineers can verify that Drizzle schema exports and SQL migration tables remain aligned.

**Why this priority**: Drizzle schema and SQL migration drift would make later repositories unsafe.

**Independent Test**: A parity test compares exported schema table names to migration `CREATE TABLE` statements and fails when one side is missing a table.

**Acceptance Scenarios**:

1. **Given** a table exists in the Drizzle schema, **When** parity tests run, **Then** the migration contains the same table.
2. **Given** a migration table is missing from the Drizzle schema, **When** parity tests run, **Then** the mismatch fails.

---

### User Story 3 - Document Purge and Ownership Boundaries (Priority: P2)

Developers can inspect the DB package README and tests to understand purge ownership and table boundaries before writing repositories.

**Why this priority**: Workspace purge and product-truth boundaries must be explicit before API and worker code writes persistent state.

**Independent Test**: Tests verify workspace-scoped tables are registered for purge coverage, and `packages/db/README.md` inventories current files and consumers.

**Acceptance Scenarios**:

1. **Given** the purge registry, **When** tests enumerate workspace-scoped tables, **Then** all required product tables are covered.
2. **Given** the module README, **When** engineers inspect it, **Then** files, logic, dependencies, and consumers are current.

### Edge Cases

- Restore must not create `persona_version_commits`; DB constraints and comments preserve head movement through `persona_heads` and `persona_head_move_audits`.
- Redis/BullMQ state is not durable truth; `queue_outbox` is the durable publication intent.
- Local `.persona/traces/` and `.persona/documents/` are not product tables.
- Future proactive message tables are P1/P2 but can be present as tables without enabling proactive sending.

## Requirements

### Functional Requirements

- **FR-001**: `packages/db` MUST define Drizzle table schemas for the v10 persistence table inventory.
- **FR-002**: The DB package MUST include an initial SQL migration with table comments, column comments where documented, indexes, unique constraints, foreign keys, and check constraints.
- **FR-003**: Root scripts MUST expose `pnpm db:generate`, `pnpm db:migrate`, and `pnpm db:check`.
- **FR-004**: `pnpm db:migrate` MUST apply migrations to `DATABASE_URL`.
- **FR-005**: Migration tests MUST verify schema/migration parity.
- **FR-006**: Integration tests MUST verify the local Postgres migration applies successfully and representative constraints/comments/indexes exist.
- **FR-007**: Purge coverage metadata MUST list all workspace-scoped product tables that should be deleted by workspace purge.
- **FR-008**: `packages/db/README.md` MUST stay current with files, logic, dependencies, and consumers.

### Key Entities

- **Workspace-scoped tables**: Durable product truth grouped by `workspace_id`.
- **Persona version tables**: Commit, document, head, and head movement audit tables.
- **Chat/trace tables**: Chat session/message/toolcall/trace and trace issue tables.
- **Queue/worker tables**: Durable outbox and worker attempt tables.
- **Purge registry**: Metadata declaring workspace purge coverage.

## Success Criteria

### Measurable Outcomes

- **SC-001**: `pnpm db:migrate` succeeds against local Postgres.
- **SC-002**: `pnpm db:check` passes schema/migration parity and migration integration tests.
- **SC-003**: `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-004**: Implementation scans show no internal mocks or Redis-as-truth shortcuts.

## Assumptions

- Task 3 does not implement repositories beyond metadata or migration helpers.
- Task 3 may add Drizzle, Drizzle Kit, and PostgreSQL client dependencies.
- The local Docker Postgres service is available at the `DATABASE_URL` from `.env.local`.
