# Task 025 Report: Workspace Bulk Delete

Date: 2026-06-30

## Summary

- Added Workbench Landing multi-select workspace deletion.
- Kept workspace product state Postgres-backed through `WorkspaceService` and `WorkspaceRepository`.
- Preserved `displayName`, Enter, Rename, and single workspace Delete behavior.
- Kept hydration and MUI provider infrastructure unchanged in this phase.

## Contracts Changed

- Added `bulkDeleteWorkspacesRequestSchema`.
- Added `bulkDeleteWorkspacesResponseSchema`.
- Added `BulkDeleteWorkspacesRequest` and `BulkDeleteWorkspacesResponse` types.
- Added `maxBulkDeleteWorkspaceCount = 50`.
- Added backend-owned gate metadata for the bulk delete request and response.

## API Route Added

- Added `POST /api/workspaces/bulk-delete` in the Fastify workspace routes.
- Added the matching Next.js API proxy at `/api/workspaces/bulk-delete`.
- Invalid payloads return stable `API_VALIDATION_ERROR`.
- Missing workspace ids return `WORKSPACE_NOT_FOUND` with missing ids in the error message/issues.

## Service And Repository Methods Added

- Added `WorkspaceService.deleteWorkspaces(workspaceIds)`.
- Added `WorkspaceRepository.deleteWorkspacesCascade(workspaceIds)`.
- Centralized all-or-nothing delete behavior in one repository transaction.
- Reused existing workspace FK cascade policy by deleting `workspaces` root rows after locking and existence checks.

## UI Files Changed

- Added Workbench Landing checkboxes, selected count, select all, clear selection, Delete selected, and confirmation dialog.
- Bulk delete success refreshes the catalog, clears selection, and shows a success state.
- `WORKSPACE_NOT_FOUND` refreshes the catalog, clears stale selection, and shows an error.
- Workspace selection remains transient React state and is not stored in Redis, BullMQ, local product directories, or durable frontend state.

## Tests Run And Results

- `node -v`: `v25.9.0`.
- `pnpm -v`: `11.7.0`.
- `pnpm typecheck`: blocked by repo engine gate because global pnpm is `11.7.0` and the repo requires `>=9.15.4 <10`.
- `pnpm test`: blocked by the same global pnpm engine mismatch.
- `pnpm lint`: blocked by the same global pnpm engine mismatch.
- `npx -y pnpm@9.15.4 typecheck`: passed.
- `npx -y pnpm@9.15.4 test`: passed, 20 files and 118 tests.
- `npx -y pnpm@9.15.4 lint`: passed.
- `npx -y pnpm@9.15.4 db:migrate`: passed, `db:migrate complete (0 applied, 2 total)`.
- `npx -y pnpm@9.15.4 web:check`: passed.
- `git diff --check`: passed.

## Drift Scan Result

- Production implementation files have no `TODO`, `FIXME`, `stub`, `placeholder`, `mock`, `fake`, or `dummy` matches.
- Production implementation files have no `localStorage`, `sessionStorage`, Redis, BullMQ, `.person`, `.persona`, demo workspace, or default workspace persistence matches.
- Test-only `mock` matches are confined to the web API client fetch boundary.

## Manual Smoke Result

- Started API on `127.0.0.1:8897`.
- Started web on `127.0.0.1:3000` with `PERSONA_MEMORY_API_BASE_URL=http://127.0.0.1:8897`.
- Opened `/`.
- Created three workspaces through the Workbench Landing UI.
- Selected two workspaces.
- Clicked Delete selected.
- Confirmed the bulk deletion dialog.
- Verified the two selected workspaces disappeared.
- Verified the unselected workspace remained.
- Refreshed the page and verified the deleted workspaces did not reappear.
- Verified direct API GET for both deleted workspace ids returned `WORKSPACE_NOT_FOUND`.
- Cleaned up the unselected smoke-test workspace after verification.

## Remaining Risks

- The global `pnpm` command remains unusable for this repo until the local/global pnpm version is aligned with `>=9.15.4 <10`.
- The existing Next.js/MUI Emotion hydration mismatch still appears in dev browser logs. This was explicitly out of scope for the bulk delete phase and no provider infrastructure was changed.
- Bulk delete currently caps requests at 50 workspace ids; larger administrative cleanup flows would need pagination or a separate server-side job design.
