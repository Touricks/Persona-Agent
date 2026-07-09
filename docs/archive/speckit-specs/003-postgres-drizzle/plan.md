# Implementation Plan: PostgreSQL and Drizzle Foundation

**Branch**: `003-postgres-drizzle` | **Date**: 2026-06-30 | **Spec**: `specs/003-postgres-drizzle/spec.md`

**Input**: Feature specification from `specs/003-postgres-drizzle/spec.md`

## Summary

Implement `packages/db` as the Drizzle/Postgres schema and migration foundation for PersonaMemory v10. Add table definitions, SQL migration, migration runner/check script, purge metadata, tests, scripts, and README updates.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Drizzle ORM, Drizzle Kit, PostgreSQL client, existing Zod contracts

**Storage**: PostgreSQL through repository-owned Docker Compose

**Testing**: Vitest unit/parity tests and Postgres integration migration tests

**Target Platform**: Node.js package consumed by future API, worker, and repository code

**Project Type**: pnpm workspace package

**Performance Goals**: Migration scripts are development/test-time only; schema imports remain local and synchronous

**Constraints**: Postgres is durable product truth; Redis/BullMQ is runtime transport only; restore moves active head without creating commits; workspace purge coverage must be explicit

**Scale/Scope**: PersonaMemory v10 P0 persistence inventory plus documented P1 proactive tables

## Constitution Check

- Source of truth: Task 3 uses `docs/persona_memory_v10/product/PRD_v10.md` and `docs/persona_memory_v10/architecture/02-persistence-postgres.md`.
- Provider gate: Not applicable because no provider-backed behavior is executed.
- Runtime dependency gate: Postgres container must be healthy before migration checks.
- Module README discipline: `packages/db/README.md` must be updated with changed files, logic, dependencies, and consumers.
- Source comments: every TypeScript source file added under `packages/db` must start with a comment; any function must have a leading comment.
- No mock final-chain gate: tests use the real local Postgres container, not in-memory persistence.

## Project Structure

### Documentation (this feature)

```text
specs/003-postgres-drizzle/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
packages/db/
├── README.md
├── drizzle.config.ts
├── migrations/
│   ├── 0000_persona_memory_v10.sql
│   └── meta/
│       └── _journal.json
├── scripts/
│   ├── check.ts
│   └── migrate.ts
└── src/
    ├── index.ts
    ├── schema.ts
    ├── purge.ts
    └── schema.test.ts
```

**Structure Decision**: Keep schema, purge metadata, migration scripts, and tests inside `packages/db`; expose root scripts that call package-local commands.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| N/A | N/A | N/A |
