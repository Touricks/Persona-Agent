---
type: feat
scope: web
layers: [web]
status: completed
date: 2026-07-01
---

# Task 048 Summary: UI Migration Phase 4 Profile Preview Version Restore

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s5.md`.

This task replaces the Profile Preview surface with target-state active/historical version context and restore workflow while preserving Product API, repository, and Postgres-backed Persona version truth. It does not add browser-local product truth, feature flags, alternate legacy routes, placeholder product state, or prototype DOM/CSS/local mutation logic from `docs/reference/UI_design/`.

## Source Gate

- `pwd`: `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`
- Branch: `0630_v10_s2`
- Required source packages were present: `docs/reference/UI_design/`, `docs/core/`, `docs/persona_memory_v10/product/`, and `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s5.md`.
- App stack matched the PersonaMemory v10 repository shape: `apps/web`, `apps/api`, `apps/worker`, `packages/contracts`, `packages/db`, `packages/persona-core`, and `packages/deepagent-runtime`.

## Profile Preview UI

- Kept Profile Preview on `/workspaces/:workspaceId/profile/preview` and replaced the active-only presentation with an Observatory-style target selector, version metadata card, version timeline, and five-domain PersonaDocument dashboard.
- Rendered active and historical states from the Product API read model; historical preview selection reads by commit but does not move the active head.
- Removed visible raw commit ids and profile build run ids from the Preview page. The UI shows version number, active/historical state, created time, source document count, and changed sections.
- Kept Profile Preview read-only for PersonaDocument content. There is no direct profile editing, source replay, source restore, or semantic diff surface.
- Kept the Trace entry as a read-only link to the existing Trace Console surface.

## Restore API Behavior

- Added `POST /api/workspaces/:workspaceId/profile-preview/restore-head`.
- The route validates route/body workspace agreement and delegates to existing `ProfileBuildRepository.restorePersonaHead`.
- Restore moves `persona_heads.active_commit_id` to an existing target-role commit and appends a `persona_head_move_audits` row with reason `restore`.
- Restore does not insert `persona_version_commits`, `persona_documents`, or `persona_profile_blocks`.
- The web confirmation dialog uses Product API restore, then refreshes active preview state from the API.
- Confirmation copy says restore selects a historical Persona version as active, existing versions remain, discarded source files are not recovered, and no new memory version is created.

## Contracts And Repository

- `packages/contracts/src/profile-preview.ts` now includes `ProfilePreviewVersionTimelineItem` and optional `versionTimeline` on Profile Preview responses.
- `packages/db/src/profile-preview-repository.ts` now lists readable PersonaDocument versions for the selected target role and flags active vs selected commits independently.
- Historical PersonaDocuments remain readable from `persona_documents` and `persona_version_commits`; Preview does not require retained raw source text.
- Profile Preview sanitization still strips optional quote-bearing fields such as fact `sourceSummary` and pattern `examples`.

## Postman

Created `docs/logs/postman/version/202607012245-ui-migration-phase4-profile-preview-restore.json` by copying `docs/logs/postman/root.json`.

The versioned collection adds `Restore Persona Head To Version` under the existing Profile Build / Preview / Chat / Trace group. It uses generic collection variables and stores no provider keys, bearer tokens, DB URLs, Redis URLs, raw source text, or private runtime data.

## Tests

- TDD/focused tests:
  - `npx -y pnpm@9.15.4 --filter @persona-memory/contracts exec vitest run src/contracts.test.ts`: pass, 7 tests.
  - `npx -y pnpm@9.15.4 --filter @persona-memory/db exec vitest run src/profile-preview-repository.test.ts`: pass, 4 tests.
  - `npx -y pnpm@9.15.4 --filter @persona-memory/api exec vitest run src/api.test.ts -t "OpenAPI|profile preview"`: pass, 5 tests.
  - `npx -y pnpm@9.15.4 --filter @persona-memory/web exec vitest run src/profile/ProfilePreviewPage.test.tsx src/profile/profile-preview-client.test.ts`: pass, 9 tests.
- Full validation:
  - `npx -y pnpm@9.15.4 typecheck`: pass.
  - `npx -y pnpm@9.15.4 test`: pass, 44 files and 265 tests.
  - `npx -y pnpm@9.15.4 lint`: pass.
  - `npx -y pnpm@9.15.4 web:check`: pass.
  - `git diff --check`: pass.
  - `jq empty docs/logs/postman/version/202607012245-ui-migration-phase4-profile-preview-restore.json`: pass.

## Runtime Smoke

- `npx -y pnpm@9.15.4 local:test:restart`: pass; Docker dependencies, API, Web, and Worker restarted.
- Product API smoke:
  - `GET http://127.0.0.1:8787/api/system/health`: returned 200.
  - `GET http://127.0.0.1:3000/api/workspaces`: returned the local test workspace.
  - `GET http://127.0.0.1:3000/api/workspaces/:workspaceId/profile-preview`: returned one active PersonaDocument and a three-entry version timeline.
- Browser smoke:
  - Playwright loaded `/workspaces/:workspaceId/profile/preview` on desktop and mobile.
  - Verified target selector, version metadata, version timeline, active/historical chips, and all five domain sections.
  - Previewed a historical version without moving the active head.
  - Opened an accessible restore confirmation dialog and restored a historical version through the same-origin Product API proxy.
  - Verified the timeline length stayed at 3 after restore, then restored the local test workspace back to version #3.
  - Verified no visible raw `persona_commit_` id, no visible `profile_build_run_` id, and no visible `provider_traces` label.
  - Screenshots captured under `apps/web/output/playwright/phase4-profile-preview-*.png`.

## Drift Scan

- `rg -n "restore|activeCommitId|persona_heads|persona_head_move_audits|persona_version_commits" apps packages -g '*.ts' -g '*.tsx'`: expected restore route/service/repository/test hits plus existing version/head consumers.
- `rg -n "rawText|canonical_conversation_messages|provider_traces|quote" apps/web/src/profile apps/web/app/workspaces -g '*.ts' -g '*.tsx'`: expected Profile Build test/status hits and one Profile Preview comment explaining evidence quotes are not rendered; no Profile Preview raw source/provider content is rendered.
- `rg -n "branch|rebase|rewrite history|unmerge|restore conversation" apps/web src packages docs -i || true`: expected docs and unrelated code-comment hits; a narrower Profile Preview route/source scan returned no Git-like restore wording.
- `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" ...implementation files...`: no hits in Phase 4 implementation files.

## Current UI Decommission

- The active-only Profile Preview visual composition is retired in favor of target-state version metadata, version timeline, restore confirmation, and refreshed five-domain dashboard layout.
- Existing Profile Preview data logic and contract-backed client behavior were reused and extended; no parallel old/new route, flag, query mode, or hidden legacy state was introduced.
- Existing restore repository semantics were reused through a Product API wrapper instead of creating a UI-local mutation path.
- No old visual component remains rendered as an alternate Profile Preview UI.
- No temporary coexistence is required for Phase 4.

## Remaining Risks

- The Trace link points to the existing read-only Trace Console route; a deeper head-movement-specific trace detail route is left to Trace Console scope.
- Semantic diff is intentionally not implemented because it is outside `s5.md` scope.
