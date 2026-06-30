# apps/worker

Status: Task 1 foundation module.

## Code Files

- `src/index.ts`: typed module marker for workspace validation.

## Implemented Business Logic

- None yet. Long-running import, profile build, merge, version save, chat import, and trace jobs begin in worker slices.

## Dependencies

- No runtime dependencies yet.
- Target stack: BullMQ, Redis, Pino, typed task client, and Zod queue payloads.

## Consumers

- Root `pnpm typecheck` and `pnpm lint` include this module.

