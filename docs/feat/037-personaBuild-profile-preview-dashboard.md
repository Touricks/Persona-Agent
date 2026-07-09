---
type: feat
scope: personaBuild
layers: [api,web]
status: completed
date: 2026-07-01
---

# Task 037 Summary: Profile Preview Dashboard

Date: 2026-07-01

## Scope

- Implemented Phase 5 only: Profile Preview dashboard for active five-domain PersonaDocument reads.
- Did not modify Profile Build worker orchestration.
- Did not implement Persona Chat or proactive messages.

## API Read Model

- Added `GET /api/workspaces/:workspaceId/profile-preview`.
- Supports optional `targetRoleId` and `commitId`.
- Defaults to the selected target role's active Persona head when `commitId` is omitted or `active`.
- Returns target roles only, selected target id, empty-state reason, active commit metadata, sanitized PersonaDocument domains, and role display names.
- Context roles are not selectable PersonaDocument owners; context role requests return `target_not_found` preview state.
- Raw source quote-bearing PersonaDocument fields are stripped from the preview response before web rendering.

## Persistence Read Model

- Added `ProfilePreviewRepository`.
- Reads from `workspace_roles`, `persona_heads`, `persona_version_commits`, and `persona_documents`.
- Supports historical commit reads without moving active heads.
- Reads relationship counterpart display names from `workspace_roles`.
- Performs no writes to workflow, version, source, or chat tables.

## Frontend

- Replaced the Profile Preview placeholder with `/workspaces/:workspaceId/profile/preview`.
- Added a target role selector backed by Product API target-role rows.
- Added empty states for no target roles, no active PersonaDocument, missing target, and missing commit.
- Added five dashboard areas: Role & Identity, Dialogue Style, Decision Logic, Relationships, and Topics.
- Relationships render as directed owner target to counterpart.
- Commit metadata shows commit number, commit id, createdAt, source document count, changed sections, and last Profile Build run id when available.
- Profile Preview does not edit PersonaDocument and does not render `sourceSummary`, pattern `examples`, provider traces, or raw source text.

## Files Changed

- `packages/contracts/src/profile-preview.ts`
- `packages/contracts/src/index.ts`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/db/src/profile-preview-repository.ts`
- `packages/db/src/profile-preview-repository.test.ts`
- `packages/db/src/index.ts`
- `packages/db/package.json`
- `apps/api/src/profile-preview-service.ts`
- `apps/api/src/routes/profile-preview.ts`
- `apps/api/src/app.ts`
- `apps/api/src/runtime-services.ts`
- `apps/api/src/server.ts`
- `apps/api/src/index.ts`
- `apps/api/src/api.test.ts`
- `apps/web/app/api/workspaces/[workspaceId]/profile-preview/route.ts`
- `apps/web/app/workspaces/[workspaceId]/profile/preview/page.tsx`
- `apps/web/src/profile/ProfilePreviewPage.tsx`
- `apps/web/src/profile/ProfilePreviewPage.test.tsx`
- `apps/web/src/profile/profile-preview-client.ts`
- `apps/web/src/profile/profile-preview-client.test.ts`
- `apps/web/src/profile/ProfileBuildPage.test.tsx`
- `apps/web/src/index.ts`
- module README files under `apps/web`, `apps/api`, `packages/db`, and `packages/contracts`

## Validation

- `npx -y pnpm@9.15.4 typecheck`: passed.
- `npx -y pnpm@9.15.4 test`: passed, 30 files and 186 tests.
- `npx -y pnpm@9.15.4 lint`: passed.
- `git diff --check`: passed before writing this report.
- Drift scan on Phase 5 implementation files for `TODO|FIXME|stub|placeholder|mock|fake|dummy`: no matches.

## Manual Smoke

- Full manual smoke was not run because creating a real active PersonaDocument through the UI requires the provider-backed Profile Build worker chain, which is outside Phase 5.
- Phase 5 behavior was verified through DB/API/web tests that create durable PersonaDocument versions through existing repositories and render the preview dashboard from the new read model.

## Remaining Risks

- Preview version switching is API-capable through `commitId`, but no dedicated UI version selector was added in this phase.
- Manual end-to-end UI smoke should be run after the local provider-backed build path is available and stable.
