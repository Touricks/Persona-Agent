---
type: feat
scope: workspace
layers: [web]
status: completed
date: 2026-06-30
---

# Task 023 Summary: Workspace Web UX and Route Migration

Date: 2026-06-30

## Scope

- Changed root `/` from Workspace Control to Workbench Landing.
- Added workspace catalog loading, empty, API error, create, rename, enter, and delete states.
- Added workspace detail route `/workspaces/[workspaceId]` with route-param workspace loading and not-found state.
- Moved Import to `/workspaces/[workspaceId]/import` and removed import-time workspace creation.
- Added workspace-scoped Roles, Profile, and Chat shell routes.
- Kept `/workspaces/[workspaceId]/trace` read-only and updated its shell navigation to use workspace-scoped links.
- Replaced root-level `/import`, `/roles`, `/profile`, `/chat`, and `/trace` with "select a workspace first" blockers.
- Added Next proxy support for workspace catalog GET, workspace GET/PATCH/DELETE, and fixed empty-body DELETE proxy forwarding.

## Web Routes Added or Changed

- `/`: Workbench Landing.
- `/import`: workspace-required blocker.
- `/roles`: workspace-required blocker.
- `/profile`: workspace-required blocker.
- `/chat`: workspace-required blocker.
- `/trace`: workspace-required blocker.
- `/workspaces/[workspaceId]`: Workspace Control.
- `/workspaces/[workspaceId]/import`: workspace-scoped Import.
- `/workspaces/[workspaceId]/roles`: workspace-scoped Roles shell.
- `/workspaces/[workspaceId]/profile`: workspace-scoped Profile shell.
- `/workspaces/[workspaceId]/chat`: workspace-scoped Chat shell.
- `/workspaces/[workspaceId]/trace`: existing read-only Trace Console with scoped shell nav.

## API Client and Proxy Changes

- `src/workspaces/workspace-client.ts` now owns browser-side Workspace API calls for list, create, get, rename, delete, and catalog state helpers.
- `src/import/import-client.ts` now requires a caller-provided `workspaceId` and posts only to `POST /api/workspaces/:workspaceId/sources`.
- `app/api/workspaces/route.ts` now proxies GET and POST.
- `app/api/workspaces/[workspaceId]/route.ts` proxies GET, PATCH, and DELETE.
- `src/import/import-api-proxy.ts` now supports generic JSON API proxying and omits `content-type: application/json` for empty DELETE bodies.

## Import Scope

- Import is workspace-scoped.
- Import uses the route param workspace id.
- Import does not create a workspace.
- Import success shows `sourceDocumentId`, filename, parse status, canonical message count, speaker summary, quality summary, and links to workspace-scoped Roles and Trace.

## Validation

- `pnpm typecheck`: blocked before script execution because global `pnpm` is `11.7.0` and repo requires `>=9.15.4 <10`.
- `pnpm test`: blocked for the same global pnpm engine mismatch.
- `pnpm lint`: blocked for the same global pnpm engine mismatch.
- `npx -y pnpm@9.15.4 typecheck`: passed.
- `npx -y pnpm@9.15.4 test`: passed, 20 files and 110 tests.
- `npx -y pnpm@9.15.4 lint`: passed.
- `npx -y pnpm@9.15.4 web:check`: passed and listed all required workspace-scoped routes.
- `git diff --check`: still blocked by pre-existing `AGENTS.md:59` trailing whitespace.
- `git diff --check -- apps/web docs/logs/task_summary/022-workspace-module-phase-1.md`: passed.
- Implementation marker scan for `TODO|FIXME|stub|placeholder|mock|fake|dummy` in `apps/web/app` and `apps/web/src` excluding tests: no matches.
- `/test` route scan under `apps/web/app`: no matches.

## Manual Smoke

- Current-code API was started on `127.0.0.1:8877` because an older API process on `8787` did not include Phase 1 `GET /api/workspaces`.
- Current-code web was restarted on `127.0.0.1:3000` with `PERSONA_MEMORY_API_BASE_URL=http://127.0.0.1:8877`.
- Applied DB migration first because the local database was missing `workspaces.last_activity_at`.
- Browser smoke created a workspace named `Smoke Workspace UI Delete Final 1782815805`.
- Confirmed Workbench Landing rendered at `/` and Workspace Control did not render there.
- Confirmed created workspace card showed id, displayName, createdAt, updatedAt, and lastActivityAt.
- Confirmed Enter navigated to `/workspaces/workspace_4ecdcc2f-3574-49f2-a795-5e79f2ba1459`.
- Confirmed Workspace Control rendered and module links included the workspace id.
- Confirmed Import navigated to `/workspaces/workspace_4ecdcc2f-3574-49f2-a795-5e79f2ba1459/import`.
- Imported a small Feishu text sample successfully.
- Confirmed import result showed `sourceDocumentId`, `feishu_input.txt`, canonical message count, speaker summary, and a Roles link containing the workspace id.
- Confirmed returning to `/` showed `lastActivityAt` changed after import.
- Confirmed UI Delete opened confirmation and removed the workspace from the list after proxy DELETE fix.

## Notes and Residual Issues

- MUI MCP tools were not exposed in the available tool set, so implementation followed existing local MUI patterns.
- Provider gate is not applicable because this Phase 2 slice does not call provider-backed behavior.
- Dev browser console still reports an Emotion/MUI hydration mismatch in App Router rendering, plus a missing favicon 404. The page remains usable and production `next build` passes, but full SSR style integration is not resolved in this slice.
- Existing unrelated worktree changes were left untouched, including pre-existing `apps/web/src/trace/trace-console-client.test.ts` deletion and `apps/web/src/trace/trace-console-client.ts` modification.
