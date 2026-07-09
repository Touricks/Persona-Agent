# Feature Spec: Local Runtime Command Suite

## User Stories

### US1 - Developer Starts Local Stack

As a developer, I can run one command to start Docker dependencies, DB migrations, API, Web, and Worker without creating test data.

Acceptance:
- `pnpm local:dev:start` starts or reuses repo-managed services.
- API health, Web root, and Worker readiness are verified before success.
- Log and process-state locations are printed.

### US2 - Tester Gets Fresh Workspace

As a tester, I can run one command to start the stack and create a clean test workspace.

Acceptance:
- `pnpm local:test-user:start` creates `.env.local` from `.env.example` only when absent.
- The command creates exactly one workspace through `POST /api/workspaces`.
- The command writes `runtime/dev-state/test-user.json` and prints the workspace URL.

### US3 - Tester Restarts App Processes

As a tester, I can restart app processes without losing local data.

Acceptance:
- `pnpm local:test:restart` stops only repo-managed API/Web/Worker processes.
- Docker named volumes and product data remain intact.
- API, Web, and Worker readiness are verified after restart.

### US4 - Integration Tester Resets Local Data

As an integration tester, I can clear local Postgres, Redis, and MinIO user data before restarting the full stack.

Acceptance:
- `pnpm local:integration:reset-start -- --yes` is required for destructive reset.
- The command refuses non-local dependency URLs.
- After reset, workspaces, BullMQ queues, and MinIO objects are empty.

## Boundaries

- No auth or user table is introduced. A "test user" means a dev/test workspace bootstrap.
- Provider-backed runtime is not mocked. `local:provider:check` uses the real configured provider.
- Unimplemented worker queues do not receive fake handlers.
