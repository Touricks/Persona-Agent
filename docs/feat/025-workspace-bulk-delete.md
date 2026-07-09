---
type: feat
scope: workspace
layers: [contracts,api,db,web]
status: completed
date: 2026-06-30
---

# Task 025 Summary: Workspace Bulk Delete

Date: 2026-06-30

## Scope

- Implemented Workbench Landing multi-select workspace bulk deletion.
- Added contract, API, service, repository, web proxy, client, and UI support.
- Kept workspace deletion all-or-nothing and Postgres-backed.
- Wrote the full implementation report at `docs/persona_memory_v10/architecture/workspace-module/report/phase4.md`.

## Files Changed

- `packages/contracts/src/source-role.ts`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/README.md`
- `packages/db/src/workspace-repository.ts`
- `packages/db/README.md`
- `apps/api/src/routes/workspaces.ts`
- `apps/api/src/workspace-service.ts`
- `apps/api/src/api.test.ts`
- `apps/api/README.md`
- `apps/web/app/api/workspaces/bulk-delete/route.ts`
- `apps/web/src/workspaces/workspace-client.ts`
- `apps/web/src/workspaces/workspace-client.test.ts`
- `apps/web/src/workspaces/WorkbenchLandingPage.tsx`
- `apps/web/src/import/ImportConversationPage.test.tsx`
- `apps/web/README.md`
- `docs/persona_memory_v10/architecture/workspace-module/bulk-delete.md`
- `docs/persona_memory_v10/architecture/workspace-module/report/phase4.md`
- `docs/logs/task_summary/025-workspace-bulk-delete.md`

## Validation

- `pnpm typecheck`, `pnpm test`, and `pnpm lint` are blocked by global pnpm `11.7.0` because the repo requires `>=9.15.4 <10`.
- `npx -y pnpm@9.15.4 typecheck`: passed.
- `npx -y pnpm@9.15.4 test`: passed, 20 files and 118 tests.
- `npx -y pnpm@9.15.4 lint`: passed.
- `npx -y pnpm@9.15.4 db:migrate`: passed.
- `npx -y pnpm@9.15.4 web:check`: passed.
- `git diff --check`: passed.

## Manual Smoke

- Created three workspaces from `/`.
- Selected two workspaces and confirmed Delete selected.
- Verified the two selected workspaces disappeared and did not reappear after refresh.
- Verified the unselected workspace remained during the smoke test.
- Verified direct API GET for deleted workspace ids returned `WORKSPACE_NOT_FOUND`.
- Cleaned up the remaining smoke-test workspace after verification.

## Notes

- Bulk delete uses `POST /api/workspaces/bulk-delete`.
- `WorkspaceService.deleteWorkspaces` delegates to `WorkspaceRepository.deleteWorkspacesCascade`.
- The repository locks all requested workspace rows before deletion and deletes none if any requested id is missing.
- Existing single delete, Enter, and Rename behavior is preserved.
- The existing MUI/Emotion hydration mismatch remains out of scope for this phase.
