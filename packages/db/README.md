# packages/db

Status: Task 3 PostgreSQL and Drizzle foundation.

## Code Files

- `drizzle.config.ts`: Drizzle Kit configuration for schema generation.
- `migrations/0000_persona_memory_v10.sql`: initial PostgreSQL migration for PersonaMemory v10 product truth tables, comments, indexes, constraints, and foreign keys.
- `migrations/meta/_journal.json`: Drizzle migration journal metadata for the initial migration.
- `scripts/migrate.ts`: SQL migration runner for local/dev Postgres using `DATABASE_URL` or the repository Docker default.
- `scripts/check.ts`: schema/migration parity check for the initial migration.
- `src/schema.ts`: Drizzle table schema inventory and canonical table-name list.
- `src/purge.ts`: workspace purge coverage metadata for workspace-scoped product tables.
- `src/schema.test.ts`: migration parity, purge coverage, local Postgres migration, comment, index, and representative constraint tests.
- `src/index.ts`: public re-export entrypoint.

## Implemented Business Logic

- PostgreSQL is the durable product truth foundation for workspaces, roles, sources, canonical messages, profile build traces, provider traces, internal evidence tables, persona versions/documents/heads/profile blocks, agents, chat sessions/messages/tool calls/traces, workflow tool calls, trace issues, queue outbox, worker runs, and proactive-message future tables.
- `pnpm db:migrate` applies SQL migrations through the package-local runner and records applied files in `persona_schema_migrations`.
- `pnpm db:check` verifies Drizzle schema table names stay in parity with the initial migration and runs DB foundation tests.
- Workspace purge coverage metadata lists every workspace-scoped table except the `workspaces` purge root.
- The migration preserves key v10 boundaries: restore moves heads through audit rows, only `conversation_profile_merge` can create persona commits, `queue_outbox` is durable queue handoff, and Redis/BullMQ is not product truth.

## Dependencies

- Runtime: `drizzle-orm`, `pg`.
- Root development/tooling: `drizzle-kit`, `tsx`, `@types/node`, `@types/pg`, TypeScript, Vitest, ESLint.

## Consumers

- Current consumers: root `pnpm db:migrate`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/api`, `apps/worker`, repository classes, migration parity checks, queue/outbox runtime, and trace/read-model APIs.
