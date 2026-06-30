# packages/provider-surface

Status: Task 1 foundation module.

## Code Files

- `src/index.ts`: typed package entrypoint reserved for provider surface exports.

## Implemented Business Logic

- None yet. Prompt templates, provider JSON schemas, tool schema metadata, and policy versions begin in provider/tool surface slices.

## Dependencies

- No runtime dependencies yet.
- Target boundary: repository-controlled provider-facing surface without database or route ownership.

## Consumers

- Future consumers: `packages/deepagent-runtime`, `apps/worker`, and provider-surface tests.
- Root `pnpm typecheck` and `pnpm lint` include this module.

