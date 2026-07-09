---
type: feat
scope: web
layers: [web]
status: completed
date: 2026-07-01
---

# Task 045 Summary: UI Migration Phase 1 Workspace Home

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s2.md`.

This task replaces the Phase 1 shell/workspace home surface with a target-state Workspace Home read model. It keeps Product API and Postgres as truth, does not add browser-local product state, does not add feature flags or old/new alternate routes, and does not copy prototype DOM/CSS/local mutation logic from `docs/reference/UI_design/`.

## Source Gate

- `pwd`: `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`
- Branch: `0630_v10_s2`
- Required source packages were present: `docs/reference/UI_design/`, `docs/core/`, `docs/persona_memory_v10/product/`, and the expected `apps/` / `packages/` modules.
- Provider readiness check passed with `provider_http=200`, `provider_status=completed`, and `provider_response_id=present`.

## Contracts

- Added `WorkspaceHomeSummaryResponse` and supporting strict schemas in `packages/contracts/src/source-role.ts`.
- The response contains:
  - durable workspace identity;
  - module counts and statuses;
  - API-owned next action;
  - API-owned activity feed.

## Product API And Repository

- Added `WorkspaceRepository.getWorkspaceHomeSummary()`.
- Added `WorkspaceService.getWorkspaceHomeSummary()`.
- Added `GET /api/workspaces/:workspaceId/home-summary`.
- Summary values are computed from persisted product tables including sources, roles, profile build runs, persona heads, chat sessions, provider traces, chat traces, and trace issues.
- Missing workspace behavior maps through the existing typed `WORKSPACE_NOT_FOUND` path.

## Web UI

- Added same-origin Next proxy `apps/web/app/api/workspaces/[workspaceId]/home-summary/route.ts`.
- Added `loadWorkspaceHomeSummary()` in `apps/web/src/workspaces/workspace-client.ts`.
- Replaced the old static Workspace Control module cards with Workspace Home cards backed by the Product API summary.
- AppShell route chips now accept Product API module statuses when Workspace Home has loaded.
- Updated the MUI shell theme to a fixed dark target-state shell without theme localStorage/sessionStorage.
- Workbench cards no longer show raw workspace ids as primary visible card text.

## Postman

Created `docs/logs/postman/version/202607012200-ui-migration-phase1-workspace-home.json` by copying `docs/logs/postman/root.json`.

Added `Get Workspace Home Summary` under the Workspace folder. The smoke case checks status 200, `summary.workspace.id`, `summary.modules`, and `summary.nextActions`.

The collection stores no provider keys, bearer tokens, DB URLs, Redis URLs, or raw source text.

## Tests

- TDD/focused tests:
  - `npx -y pnpm@9.15.4 --filter @persona-memory/contracts test -- --run src/contracts.test.ts`: pass.
  - `npx -y pnpm@9.15.4 --filter @persona-memory/db test -- --run src/workspace-repository.test.ts`: pass.
  - `npx -y pnpm@9.15.4 --filter @persona-memory/api test -- --run src/api.test.ts`: pass.
  - `npx -y pnpm@9.15.4 --filter @persona-memory/web test -- --run src/workspaces/workspace-client.test.ts src/workspaces/workspace-home-proxy.test.ts src/import/ImportConversationPage.test.tsx`: pass.
- Full validation:
  - `npx -y pnpm@9.15.4 typecheck`: pass.
  - `npx -y pnpm@9.15.4 test`: pass, 44 files and 260 tests.
  - `npx -y pnpm@9.15.4 lint`: pass.
  - `npx -y pnpm@9.15.4 web:check`: pass.
  - `git diff --check`: pass.
  - `jq empty docs/logs/postman/version/202607012200-ui-migration-phase1-workspace-home.json`: pass.

## Runtime Smoke

- `npx -y pnpm@9.15.4 local:test:restart`: pass; API, Web, and Worker restarted.
- Product API smoke:
  - `GET http://127.0.0.1:8787/api/workspaces/:workspaceId/home-summary`: returned 200 with all six module keys and a next action.
- Next proxy smoke:
  - `GET http://127.0.0.1:3000/api/workspaces/:workspaceId/home-summary`: returned the same six module keys and next action.
- Browser smoke:
  - `npx -y pnpm@9.15.4 web:hydration-check`: pass, no hydration messages or page errors.
  - Playwright loaded `/`, verified Workbench copy, and captured `apps/web/output/playwright/phase1-workbench-desktop.png`.
  - Playwright loaded `/workspaces/:workspaceId`, verified Workspace Home, next action, Activity, all six module links, no visible raw workspace id, and no horizontal overflow.
  - Captured `apps/web/output/playwright/phase1-workspace-home-desktop.png` and `apps/web/output/playwright/phase1-workspace-home-mobile.png`.
  - Browser smoke found no page errors or blocking console errors.

## Drift Scan

- Broad scan found existing test-only mocks/fakes and existing mocked fetch boundaries.
- Non-test implementation scan found one existing MUI textarea placeholder attribute in `apps/web/src/chat/PersonaChatSessionPage.tsx`; it is display copy for the question input, not mock product state.
- `localStorage|sessionStorage` scan over `apps/` and `packages/` TypeScript sources found no matches.

## Current UI Decommission

- The old rendered Workspace Control surface is retired as the workspace route experience.
- Static module status logic is no longer the Workspace Home truth source when the summary read model is loaded.
- Existing Workbench CRUD and module route components remain as current target-state surfaces for later phases; no old/new feature flags, query params, hidden legacy modes, or alternate legacy routes were introduced.
- Useful existing route/link logic was reused through `AppShell` and `read-model.ts`; prototype DOM, inline CSS, and prototype-local mutation logic were not copied.

## Remaining Risks

- The current next-action policy is intentionally small and generic. Later phases can refine it with deeper module-specific readiness once Import, Roles, Profile Build, Preview, Chat, and Trace surfaces are migrated.
- The reference UI prototype directory is ignored by ESLint because it is design-source input, not product code.
