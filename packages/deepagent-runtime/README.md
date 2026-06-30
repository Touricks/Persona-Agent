# packages/deepagent-runtime

Status: Task 1 foundation module.

## Code Files

- `src/index.ts`: typed package entrypoint reserved for DeepAgent runtime exports.

## Implemented Business Logic

- None yet. DeepAgent composition, profile read tools, reply-status toolcall enforcement, and trace adapters begin in later slices.

## Dependencies

- No runtime dependencies yet.
- Target boundary: toolcall orchestration only; product truth remains in Postgres-backed repositories.

## Consumers

- Future consumers: `apps/api`, `apps/worker`, `packages/provider-surface`, and DeepAgent tests.
- Root `pnpm typecheck` and `pnpm lint` include this module.

