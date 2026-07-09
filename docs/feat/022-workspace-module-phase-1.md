---
type: feat
scope: workspace
layers: [api,db]
status: completed
date: 2026-06-30
---

# Task 022 Summary: Workspace Module Phase 1

Date: 2026-06-30

## Scope

- Added a backend `WorkspaceService` as the API-owned entry point for workspace lifecycle behavior.
- Added a DB `WorkspaceRepository` for create, list, get, update, touch activity, and delete operations.
- Added workspace API read/write routes:
  - `GET /api/workspaces`
  - `POST /api/workspaces`
  - `GET /api/workspaces/:workspaceId`
  - `PATCH /api/workspaces/:workspaceId`
  - `DELETE /api/workspaces/:workspaceId`
- Updated source import flow so imports require an existing workspace through `WorkspaceService.requireWorkspace`.
- Updated source import flow so successful import persistence touches workspace `lastActivityAt`.
- Added workspace `lastActivityAt` contract and DB support.
- Added an idempotent `0001_workspace_last_activity.sql` migration.
- Updated API tests for workspace lifecycle routes, missing workspace import failure, successful import activity touch, and runtime dependency injection.

## Files Changed

- `apps/api/src/workspace-service.ts`
- `apps/api/src/routes/workspaces.ts`
- `apps/api/src/app.ts`
- `apps/api/src/runtime-services.ts`
- `apps/api/src/server.ts`
- `apps/api/src/source-import-service.ts`
- `apps/api/src/openapi.ts`
- `apps/api/src/api.test.ts`
- `packages/contracts/src/source-role.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/contracts.test.ts`
- `packages/db/src/workspace-repository.ts`
- `packages/db/src/source-import-repository.ts`
- `packages/db/src/schema.ts`
- `packages/db/src/index.ts`
- `packages/db/package.json`
- `packages/db/migrations/0000_persona_memory_v10.sql`
- `packages/db/migrations/0001_workspace_last_activity.sql`
- `packages/db/migrations/meta/_journal.json`

## Contracts

- `workspaceIdSchema` validates durable workspace ids.
- `workspaceSchema` and `workspaceResponseSchema` include required `lastActivityAt`.
- `workspaceSummarySchema`, `listWorkspacesResponseSchema`, `updateWorkspaceRequestSchema`, and `deleteWorkspaceResponseSchema` define Phase 1 list/update/delete surfaces.
- `workspaceRecordSchema` and `createWorkspaceResponseSchema` remain backward-compatible for existing source import consumers while preserving `lastActivityAt` when returned.

## DB

- `workspaces.last_activity_at` is now part of the Drizzle schema and baseline migration.
- `workspace_last_activity_at_idx` supports activity-sorted workspace reads.
- `0001_workspace_last_activity.sql` backfills and enforces `last_activity_at` for existing databases.
- `WorkspaceRepository.deleteWorkspace` relies on existing foreign-key cascades for workspace-owned rows.

## API

- `POST /api/workspaces` now uses `WorkspaceService.createWorkspace`.
- Missing `WorkspaceService` injection returns `API_DEPENDENCY_MISSING`.
- Source import no longer owns the public workspace creation path.
- Source import validates workspace existence before artifact storage and DB persistence.
- Source import touches workspace activity after successful persisted import.

## Validation

- `node -v`: `v25.9.0`.
- `pnpm -v`: `11.7.0`.
- `./node_modules/.bin/tsc --noEmit -p tsconfig.json`: passed.
- `./node_modules/.bin/vitest run --passWithNoTests`: passed, 18 files and 99 tests.
- `./node_modules/.bin/eslint . --max-warnings=0`: passed.
- `./node_modules/.bin/tsx packages/db/scripts/check.ts`: passed, `db:check parity ok (29 tables)`.
- `git diff --check -- apps/api packages/contracts packages/db`: passed.

## Blockers and Notes

- `pnpm typecheck`, `pnpm test`, and `pnpm lint` did not start because local `pnpm` is `11.7.0` while the repo engine range is `>=9.15.4 <10`.
- `corepack` was not available locally, so the pinned pnpm version could not be activated in this shell.
- Full `git diff --check` is still blocked by pre-existing trailing whitespace in `AGENTS.md:59`, which was not part of this implementation slice.
- Web routing was intentionally not changed in Phase 1. Root `/`, Workbench Landing, and `/workspaces/[workspaceId]` Workspace Control remain Phase 2 work.
- Existing unrelated `apps/web` diffs were left untouched.
