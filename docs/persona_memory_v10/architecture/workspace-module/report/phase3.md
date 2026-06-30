# Task 024 Summary: Workspace Module Phase 3 Cleanup and Verification

Date: 2026-06-30

## Scope

- Audited the Phase 1 and Phase 2 workspace implementation against the workspace module spec.
- Removed the remaining production drift where `SourceImportRepository` still exposed workspace creation and workspace read helpers.
- Kept workspace creation owned by `WorkspaceService` and `WorkspaceRepository`.
- Verified source import requires an existing workspace and does not auto-create one.
- Verified successful source import updates workspace `lastActivityAt`.
- Verified root-level module routes are blockers and active module routes are workspace-scoped.
- Verified trace remains a read-only route.

## Validation Result

- `node -v`: `v25.9.0`.
- `pnpm -v`: `11.7.0`.
- `pnpm typecheck`: blocked before script execution because global `pnpm` is `11.7.0` and repo requires `>=9.15.4 <10`.
- `pnpm test`: blocked for the same global pnpm engine mismatch.
- `pnpm lint`: blocked for the same global pnpm engine mismatch.
- `npx -y pnpm@9.15.4 typecheck`: passed.
- `npx -y pnpm@9.15.4 test`: passed, 20 files and 109 tests.
- `npx -y pnpm@9.15.4 lint`: passed.
- `npx -y pnpm@9.15.4 db:migrate`: passed, `db:migrate complete (0 applied, 2 total)`.
- `git diff --check`: still blocked by pre-existing trailing whitespace in `AGENTS.md:59`.
- `git diff --check -- packages/db apps/api apps/web docs/logs docs/persona_memory_v10`: passed.

## Drift Scan Result

- `fake|mock|dummy|placeholder|DEFAULT_WORKSPACE|demoWorkspace|workspace_123|workspace-demo|hardcoded workspace`: acceptable test fixtures, README notes, and provider-boundary mocks only. No production fake workspace id remains.
- `localStorage.*workspace|sessionStorage.*workspace`: no matches.
- `/test|manual DTO|manualDto|fixture builder|buildCandidateObservation`: acceptable API test guard and documentation matches only. No `/test` route or manual DTO builder was introduced.
- `redis.*workspace|bullmq.*workspace|\.person|\.persona`: no workspace product state in Redis or BullMQ. `.persona/artifacts` remains object-store local artifact storage, not workspace product truth.
- `href=.*"/(import|roles|profile|chat|trace)"|href=.*'/(import|roles|profile|chat|trace)'`: no root module href matches in `apps/web`.
- `createWorkspace|SourceImportService.*createWorkspace|displayName|lastActivityAt|last_activity_at`: expected production matches only after cleanup. `SourceImportService.createWorkspace` is absent.

## Route Map After Migration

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
- `/workspaces/[workspaceId]/trace`: read-only Trace Console.

## Workspace Contract Field Names

- Workspace contracts use `displayName` as the public field name.
- The DB column is `display_name` and is mapped to contract `displayName`.
- No public workspace contract uses a separate `name` field.
- Workspace read contracts include `lastActivityAt`.

## SourceImportService.createWorkspace Status

- `SourceImportService.createWorkspace` is absent.
- `POST /api/workspaces` is handled by `WorkspaceService.createWorkspace`.
- Source import validates workspace existence through the workspace service boundary before importing.
- `SourceImportRepository` no longer exposes `createWorkspace` or `getWorkspaceById`.
- Source import tests now create fixture workspaces through `WorkspaceRepository`.

## Delete Cascade Coverage

- `WorkspaceRepository.deleteWorkspace` owns workspace deletion.
- Current cascade coverage depends on workspace foreign keys for imported source documents, canonical messages, role bindings, profile build inputs, profile build runs, profile versions, trace spans, trace events, and chat-turn associations.
- Phase 3 did not find a current workspace-scoped table outside repository delete coverage.

## Manual Smoke

- Started current API on `127.0.0.1:8897`.
- Started current web on `127.0.0.1:3000` with `PERSONA_MEMORY_API_BASE_URL=http://127.0.0.1:8897`.
- Confirmed `/` renders Workbench Landing and does not render Workspace Control.
- Created a workspace and entered `/workspaces/:workspaceId`.
- Confirmed module links are workspace-scoped.
- Imported a valid Feishu text sample from `/workspaces/:workspaceId/import`.
- Confirmed import result includes `sourceDocumentId` and workspace-scoped next-step links.
- Confirmed `lastActivityAt` changed after import.
- Confirmed UI delete removes the workspace and a follow-up GET returns `WORKSPACE_NOT_FOUND`.
- Confirmed direct POST to `/api/workspaces/nonexistent/sources` returns `WORKSPACE_NOT_FOUND`.
- Confirmed root `/import` and `/trace` cannot create or import workspace data.

## Files Changed In Phase 3

- `packages/db/src/source-import-repository.ts`
- `packages/db/src/source-import-repository.test.ts`
- `packages/db/src/role-repository.test.ts`
- `packages/db/src/profile-build-repository.test.ts`
- `packages/db/src/trace-console-repository.test.ts`
- `packages/db/README.md`
- `docs/persona_memory_v10/architecture/workspace-module/report/phase3.md`
- `docs/logs/task_summary/024-workspace-module-phase-3-cleanup.md`

## Remaining Risks

- The default `pnpm` command remains blocked until the local/global pnpm version is aligned with the repo engine range.
- Full `git diff --check` remains blocked by pre-existing `AGENTS.md:59` trailing whitespace outside this Phase 3 slice.
- The dev browser still reports an Emotion/MUI hydration mismatch from the existing App Router setup. Phase 3 verified the workspace flow remains usable, but did not resolve SSR style integration.
