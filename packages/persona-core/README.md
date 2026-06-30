# packages/persona-core

Status: Task 1 foundation module.

## Code Files

- `src/index.ts`: typed package entrypoint reserved for domain policy exports.

## Implemented Business Logic

- None yet. Role policies, profile merge policy, version hash policy, reply-status policy, and block formatting begin in later slices.

## Dependencies

- No runtime dependencies yet.
- Target boundary: pure domain policy without provider transport, route handlers, or database connections.

## Consumers

- Future consumers: `apps/api`, `apps/worker`, `packages/deepagent-runtime`, and tests.
- Root `pnpm typecheck` and `pnpm lint` include this module.

