# packages/db

Status: Task 1 foundation module.

## Code Files

- `src/index.ts`: typed package entrypoint reserved for persistence exports.

## Implemented Business Logic

- None yet. Drizzle schema, migrations, repositories, transactions, and purge behavior begin in persistence slices.

## Dependencies

- No runtime dependencies yet.
- Target stack: PostgreSQL, Drizzle ORM, and Drizzle Kit migrations.

## Consumers

- Future consumers: `apps/api`, `apps/worker`, and persistence tests.
- Root `pnpm typecheck` and `pnpm lint` include this module.

