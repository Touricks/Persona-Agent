---
type: feat
scope: trace
layers: [api,db,web,contracts]
status: completed
date: 2026-06-30
---

# Task 019 Summary: Trace Console Read-Only UI/API

Date: 2026-06-30

## Scope

- Added Trace Console contract schemas for workspace overview, profile-build detail, Persona Chat detail, reply-status audit, queue outbox, worker runs, and trace issues.
- Added `TraceConsoleRepository` with SELECT-only read methods for persisted import, profile build, provider trace, version/head movement, Persona Chat, queue, worker, and issue rows.
- Added Fastify GET routes:
  - `GET /api/workspaces/:workspaceId/trace`
  - `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`
  - `GET /api/workspaces/:workspaceId/trace/chat/:sessionId`
  - `GET /api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId`
- Added Next.js Trace Console shell navigation and workspace-scoped route `app/workspaces/[workspaceId]/trace/page.tsx` backed by the Product API overview response.
- Updated touched module READMEs and web package metadata.

## Safety Notes

- Trace Console implementation is read-only: no Trace Console write routes and no write SQL in the Trace Console repository/service/route files.
- No `/test` routes, manual DTO builders, synthetic product fixture UI, or free custom input controls were added.
- Provider gate is not applicable to this slice because it does not call external provider endpoints.
- MUI MCP discovery was attempted through available tool discovery, but `mui_mcp`, `useMuiDocs`, and `fetchDocs` were not exposed; implementation follows existing local MUI shell patterns.

## Validation

- `pnpm contracts:check`: passed, 1 file, 6 tests.
- `pnpm db:check`: passed, parity ok, 8 files, 29 tests.
- `pnpm api:check`: passed, 1 file, 17 tests.
- `pnpm web:check`: passed, Next production build with `/trace` static and `/workspaces/[workspaceId]/trace` dynamic routes.
- `pnpm typecheck`: passed.
- `pnpm test`: passed, 16 files, 82 tests.
- `pnpm lint`: passed with zero warnings.
- `git diff --check`: passed.
- Marker scan for `TODO|FIXME|stub|placeholder|mock|fake|dummy` in implementation files: no matches.
- Trace Console write SQL scan: no matches.
- Trace Console write-method route scan: no matches.
- `/test` and manual DTO-builder scan in implementation files: no matches.
- Trace UI free custom input scan: no matches.
