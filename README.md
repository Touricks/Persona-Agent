# PersonaMemory Local Runtime

This repository is a TypeScript monorepo for the PersonaMemory v10 web, API, worker, contracts, persistence, provider-surface, and local runtime tooling.

## Local Commands

- `pnpm local:dev:start`: starts Docker dependencies, initializes MinIO, runs DB migrations, and starts API, Web, and Worker processes without creating test data.
- `pnpm local:test-user:start`: performs the same startup and creates one test workspace through the Product API. The command writes `runtime/dev-state/test-user.json` and prints the workspace URL.
- `pnpm local:test:restart`: restarts only repo-managed API, Web, and Worker processes without deleting Docker volumes or product data.
- `pnpm local:integration:reset-start -- --yes`: destructive local reset. It stops repo-managed app processes, validates local-only dependency URLs, clears Docker named volumes, migrates the database, restarts API/Web/Worker, and verifies empty workspace, Redis queue, and MinIO states.
- `pnpm local:services:stop`: stops repo-managed API, Web, and Worker processes recorded under `runtime/dev-state/services.json`.
- `pnpm local:provider:check`: verifies the configured `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` with a real Responses API request without printing secrets.

Runtime logs are written under `runtime/dev-logs/`. Process state is written under `runtime/dev-state/`. Both directories are ignored by Git.

## Manual Defaults

- API: `http://127.0.0.1:8787`
- Web: `http://127.0.0.1:3000`
- Postgres: `localhost:5433`
- Redis: `localhost:6380`
- MinIO API: `localhost:9000`
- MinIO Console: `localhost:9001`
