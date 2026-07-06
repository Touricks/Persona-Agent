# packages/local-dev

Status: Local runtime command suite for PersonaMemory development, test bootstrap, restart, destructive integration reset, managed service stop, and provider preflight.

## Code Files

- `src/cli.ts`: command-line entrypoint that dispatches role-based local runtime commands.
- `src/local-dev.ts`: orchestration for environment setup, Docker dependencies, migrations, managed app processes, provider checks, reset safety, and smoke verification.
- `src/local-dev.test.ts`: unit tests for command parsing, environment copying, secret redaction, reset guardrails, reset confirmation, stale state cleanup, and unmanaged port conflicts.

## Implemented Business Logic

- `dev:start` starts Docker dependencies, runs migrations, and starts API, Web, and Worker without creating data. The MinIO bucket is self-provisioned by the API at startup (`ArtifactStore.ensureBucket()`), so there is no separate MinIO init step.
- `test-user:start` starts the same stack, creates a test workspace through the Product API, writes `runtime/dev-state/test-user.json`, and prints the workspace URL.
- `test:restart` stops only repo-managed app process groups and restarts them without clearing Docker volumes.
- `integration:reset-start -- --yes` validates local-only dependency URLs, clears Compose named volumes, restarts the stack, and verifies empty workspace, queue, and MinIO object state.
- `services:stop` stops only processes recorded in `runtime/dev-state/services.json` whose saved cwd still matches the current repository.
- `provider:check` sends a real Responses API request using `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` without printing secrets.
- API and Web ports are fixed. If `8787` or `3000` is occupied by an unmanaged process, local commands fail instead of switching ports.
- Worker readiness parsing tolerates pnpm banner lines and reads the final JSON payload from the worker `ready -- --json` command.

## Dependencies

- Runtime: Node.js built-ins, global `fetch`, Docker Compose, pnpm, and the repository app/package scripts.
- Test/dev inherited from the root workspace: TypeScript, Vitest, and `@types/node`.

## Consumers

- Current consumers: root `pnpm local:dev:start`, `pnpm local:test-user:start`, `pnpm local:test:restart`, `pnpm local:integration:reset-start`, `pnpm local:services:stop`, `pnpm local:provider:check`, and `pnpm local-dev:check`.
