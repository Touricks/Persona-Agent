# PersonaMemory Local Runtime

This repository is a TypeScript monorepo for the PersonaMemory v10 web, API, worker, contracts, persistence, AI registry/transport (`packages/ai`), and local runtime tooling.

## Manual Route Book

| Surface | Route |
|---|---|
| Workbench Landing | `/` |
| Workspace Home | `/workspaces/:workspaceId` |
| Import | `/workspaces/:workspaceId/import` |
| Roles / Speaker Binding | `/workspaces/:workspaceId/roles` |
| Profile Build | `/workspaces/:workspaceId/profile/build` |
| Profile Preview / Restore | `/workspaces/:workspaceId/profile/preview` |
| Persona Chat | `/workspaces/:workspaceId/chat`, `/workspaces/:workspaceId/chat/:sessionId` |
| Trace Overview | `/workspaces/:workspaceId/trace` |
| Profile Build Trace | `/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` |
| Chat Trace | `/workspaces/:workspaceId/trace/chat/:sessionId`, `/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` |

Root compatibility routes `/import`, `/roles`, `/profile`, `/chat`, and `/trace` are workspace-selection blockers only. They do not host old full-page UI.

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

## Known P1 Follow-ups

- Full repeatable Playwright E2E workflow script. The existing browser script is `pnpm web:hydration-check`.
- Newman/Postman runner for versioned Postman collections.
- Dedicated Persona Agent card/read model only if future product scope needs first-class agent settings/status.
- Chat role-list filtering hardening before richer role-resolution UX.
