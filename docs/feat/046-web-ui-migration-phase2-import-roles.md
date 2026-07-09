---
type: feat
scope: web
layers: [web]
status: completed
date: 2026-07-01
---

# Task 046 Summary: UI Migration Phase 2 Import And Roles

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s3.md`.

This task replaces the Import and Roles / Speaker Binding presentation with target-state MUI surfaces while preserving the existing Product API, repository, and Postgres-backed truth. It does not add browser-local product truth, feature flags, alternate old UI routes, placeholder product state, or prototype DOM/CSS/local mutation logic from `docs/reference/UI_design/`.

## Source Gate

- `pwd`: `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`
- Branch: `0630_v10_s2`
- Required source packages were present: `docs/reference/UI_design/`, `docs/core/`, `docs/persona_memory_v10/product/`, and `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s3.md`.
- Provider readiness check passed with `provider_http=200`, `provider_status=completed`, and `provider_response_id=present`.

## Import UI

- Reworked `apps/web/src/import/ImportConversationPage.tsx` into a source intake and result/next-steps layout.
- Replaced the old source-format select with MUI `ToggleButtonGroup` / `ToggleButton` segmented parser controls for Feishu text and canonical JSONL.
- Kept upload, paste, and submit behavior backed by `POST /api/workspaces/:workspaceId/sources`.
- Kept raw transcript text only in the Import source input.
- Removed visible workspace/source id result rows; retained the source id only inside the Roles next-action URL.
- Added parser quality warning rendering from the existing import response.

## Roles / Binding UI

- Reworked the Role Registry presentation around shared primitives:
  - `RoleClassChip`
  - `SourceListItem`
  - `ProcessedSourceCard`
  - `BindingDecisionControl`
- Renamed the source sections to Pending source queue and Processed source history.
- Removed visible raw source ids from source cards while keeping source ids in component state and route/query behavior.
- Preserved pending source deletion through the existing Product API route.
- Preserved processed source history as read-only with explicit binding-locked state.
- Preserved all five public binding decisions: existing target, new target, existing context, new context, and other.
- Preserved `other` as non-profile-owning discard behavior.

## API And Contracts

- No Product API route changes.
- No contract or repository changes.
- Existing Import and Role Binding clients continue to call the same same-origin proxy routes and Fastify Product API endpoints.

## Postman

Created `docs/logs/postman/version/202607012215-ui-migration-phase2-import-roles.json` by copying `docs/logs/postman/root.json`.

The collection keeps generic variables and existing source import / role binding smoke cases. It stores no provider keys, bearer tokens, DB URLs, Redis URLs, or raw private source text.

## Tests

- TDD/focused tests:
  - `npx -y pnpm@9.15.4 --filter @persona-memory/web exec vitest run src/import/ImportConversationPage.test.tsx src/roles/RoleRegistryPage.test.tsx`: pass, 20 tests.
- Full validation:
  - `npx -y pnpm@9.15.4 typecheck`: pass.
  - `npx -y pnpm@9.15.4 test`: pass, 44 files and 261 tests.
  - `npx -y pnpm@9.15.4 lint`: pass.
  - `npx -y pnpm@9.15.4 web:check`: pass.
  - `git diff --check`: pass.
  - `jq empty docs/logs/postman/version/202607012215-ui-migration-phase2-import-roles.json`: pass.

## Runtime Smoke

- `npx -y pnpm@9.15.4 local:test:restart`: pass; API, Web, and Worker restarted.
- Product API smoke:
  - `GET http://127.0.0.1:8787/api/system/health?verbose=false`: returned 200.
  - `GET http://127.0.0.1:8787/api/workspaces`: returned the local test workspace.
  - `GET http://127.0.0.1:8787/api/workspaces/:workspaceId/sources`: returned pending and processed source summaries.
  - `GET http://127.0.0.1:8787/api/workspaces/:workspaceId/roles`: returned target roles.
- Browser smoke:
  - Playwright loaded `/workspaces/:workspaceId/import` and verified Source Intake, Parser contract, Feishu text, Canonical JSONL, Result & next steps, no old raw workspace-id copy, no horizontal overflow, and no page/console errors.
  - Playwright loaded `/workspaces/:workspaceId/roles?sourceDocumentId=:sourceDocumentId` and verified Pending source queue, Processed source history, source speaker binding, all five decisions, semantic target/context/other copy, no legacy Unknown/Ignore/Create other/Bind Existing Role text, no visible raw workspace/source ids, no horizontal overflow, and no page/console errors.
  - Playwright selected processed source history and verified the binding-locked read-only state.
  - Screenshots captured under `apps/web/output/playwright/phase2-*.png`.

## Drift Scan

- `rg -n "unknown|ignore|Create other|Bind" apps/web/src/roles packages/contracts -g '*.ts' -g '*.tsx'`: expected hits only in type/contract names, existing Zod `unknown` schemas, tests that assert legacy text is absent, and binding terminology.
- `rg -n "mock|fake|dummy|placeholder" apps packages -g '*.ts' -g '*.tsx' -i`: existing test-only mocks/fakes plus the existing Persona Chat composer placeholder; no Phase 2 mock product state was added.
- `rg -n "rawText|raw text|sourceText" apps/web/src -g '*.ts' -g '*.tsx'`: Import source input/client paths, tests, and existing chat transcript hash fixtures only.

## Current UI Decommission

- The old rendered Import composition is retired in favor of the target-state source intake and result/next-steps layout.
- The old rendered Roles source list / binding-card composition is retired in favor of target-state pending queue, processed history, role-class chips, and binding decision controls.
- Existing data logic for import submission, source loading, role loading, pending deletion, role edits, and binding confirmation was reused.
- No old/new feature flags, query params, hidden legacy modes, or alternate legacy routes were introduced.
- Prototype DOM, inline CSS, and prototype-local mutation logic were not copied.

## Remaining Risks

- The Roles page intentionally remains dense for sources with many speakers; later visual polish can improve scannability without changing the five-decision Product API contract.
- Source-speaker sample snippets remain visible in the active pending binding workflow because they are the existing API-backed evidence users need to classify speakers.
