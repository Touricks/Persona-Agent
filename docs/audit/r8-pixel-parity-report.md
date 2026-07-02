# R8 Pixel-Parity Design Lock Report

Date: 2026-07-02

## Design Read Log

- Read `docs/persona_memory_v10/prompts/07021200-UIparity/summary.md`.
- Read `docs/reference/UI_design/project/PersonaMemory Landing.dc.html`.
- Read the Workbench, shared shell/sidebar, Workspace Home, and adjacent module sections in `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`.
- Followed the local import `docs/reference/UI_design/project/support.js` for the executable design runtime and state rendering.
- Compared same-name condition screenshots under `docs/persona_memory_v10/prompts/07021200-UIparity/condition/{desired,current}/`; module body screenshots were observed but left out of implementation because R8 forbids Import, Roles, Profile Build, Profile Preview, Chat, and Trace body migration.

## Route Strategy

- `/` remains the unresolved root routing state for future auth-aware routing.
- `/landing` renders the UI-only Landing/Auth facade.
- `/workbench` renders the Product API-backed Workbench catalog.
- `/workspaces/[workspaceId]` renders Product API-backed Workspace Home.

## Gap List Before Implementation

| Surface | Before gap | Planned fix |
| --- | --- | --- |
| Landing/Auth | Already close to `PersonaMemory Landing.dc.html`; only route strategy and UI-only auth boundary needed confirmation. | Preserve existing facade and capture evidence. |
| Workbench | Header actions were in the brand row, heading was oversized, card row started too low, and refresh appeared as a non-target top action. | Move actions beside heading, match heading scale, remove visible refresh from target header, keep cards full-click with overflow rename/delete. |
| Workspace Home | Desktop sidebar showed crowded descriptions/status chips; module cards were tall dashboard cards with engineering counters; next action sat in the orbital hub. | Compact sidebar nav, move status to module cards only, make cards closer to design proportions, move next action into activity panel. |
| Data truth | Workbench card subtitle and Workspace Home statuses needed to stay API/read-model-backed. | Preserve API-backed active profile labels, module statuses, next action, activity, and empty states; add no fake product data. |

## Screenshot Evidence

| Surface | Reference | Before | After |
| --- | --- | --- | --- |
| Landing/Auth | `apps/web/output/playwright/r8-reference/landing-auth-reference.png` | `apps/web/output/playwright/r8-before/landing-auth-before.png` | `apps/web/output/playwright/r8-final/landing-auth-final.png` |
| Workbench | `apps/web/output/playwright/r8-reference/workbench-reference.png` | `apps/web/output/playwright/r8-before/workbench-before.png` | `apps/web/output/playwright/r8-final/workbench-final.png` |
| Workspace Home | `apps/web/output/playwright/r8-reference/workspace-home-reference.png` | `apps/web/output/playwright/r8-before/workspace-home-before.png` | `apps/web/output/playwright/r8-final/workspace-home-final.png` |

Metrics:

- Before metrics: `apps/web/output/playwright/r8-before/r8-before-metrics.json`
- Final metrics: `apps/web/output/playwright/r8-final/r8-final-metrics.json`

## Layout Delta Table Summary

| Element | Reference | Before | After | Verdict |
| --- | --- | --- | --- | --- |
| Workbench heading | `x=64 y=118 h=40` | `x=64 y=133 h=51` | `x=64 y=128 h=38` | Improved; within visual tolerance. |
| Workbench action group | Beside heading at upper right | In brand row at page top | Beside heading at upper right | Improved; close to target. |
| Workbench first card | Target row around `y=235`, width about `302` | `y=277 w=302 h=177` | `y=241 w=302 h=177` | Improved; close to target. |
| Workspace sidebar nav | Compact labels only | Labels plus descriptions and status chips | Compact labels only | Improved; closer to source. |
| Workspace Home module cards | Compact icon/title/copy/status cards | `h=220` with counters and updated text | `h=202` with bottom status pill | Improved; within card-size target. |
| Workspace Home activity | Wide panel below module grid | Lower and visually heavy | Wide panel, target-style rows, next action integrated | Improved; remaining delta from real data count/name. |

## Implemented Changes

- Updated `apps/web/src/workspaces/WorkbenchLandingPage.tsx` to move Workbench actions into the heading row, match heading scale, and remove the visible refresh header control.
- Updated `apps/web/src/shell/AppShell.tsx` to make desktop workspace navigation compact and remove crowded sidebar descriptions/status chips.
- Updated `apps/web/src/workspaces/WorkspaceControlPage.tsx` to compact module cards, render API-backed status pills at the bottom, remove visible engineering counters from cards, and move the next action into the activity panel.
- Updated `apps/web/src/import/ImportConversationPage.test.tsx` with render assertions for the target visual structure.
- Added local issue split docs under `docs/logs/issues/`.

## Product/Data Boundaries

- Workbench still loads real workspaces from `GET /api/workspaces`.
- Workbench active-profile subtitles remain API-backed via `activeProfile`; missing active profile renders an explicit empty state.
- Workspace Home still loads `GET /api/workspaces/:workspaceId/home-summary`.
- Module statuses, next action, and recent activity remain read-model-backed.
- No fake workspaces, fake profiles, fake activity, browser-local product truth, legacy UI mode, feature flag, query-param variant, `/test`, cookies, session storage, or local storage auth simulation was added.

## Remaining Visual Gaps

- `/landing` remains a UI-only facade until real auth exists.
- `/` is intentionally unresolved and therefore is not the Workbench visual surface.
- Workbench does not show the design's `Alex Rivera` footer block because adding a fake current user would violate the auth/product truth boundary.
- Local workspace names are longer than the design seed names, so title/card text wraps or truncates earlier.
- Deep module body screenshots in the condition set remain out of scope for this sprint.

## Current UI Decommission Status

- `/workbench` renders the new Observatory Workbench composition directly.
- `/workspaces/[workspaceId]` renders the new Observatory Workspace Home composition directly.
- `/landing` renders the new Landing/Auth facade and is not an old Workbench duplicate.
- No old/new toggle, legacy mode, feature flag, or alternate old route was introduced.
- Import, Roles, Profile Build, Profile Preview, Chat, and Trace bodies remain pending for later module-specific sprints.

## Tests And Checks

- `npx -y pnpm@9.15.4 exec vitest run apps/web/src/import/ImportConversationPage.test.tsx` passed.
- `npx -y pnpm@9.15.4 typecheck` passed.
- `npx -y pnpm@9.15.4 lint` passed.
- `npx -y pnpm@9.15.4 test` passed: 45 files, 274 tests.
- `git diff --check` passed.
- Browser console/page-error smoke passed for `/landing`, `/workbench`, and `/workspaces/workspace_d89f8fca-fadf-43e4-bdb2-32970763e7f4`.
- `rg -n "localStorage|sessionStorage|document.cookie|Set-Cookie" apps/web -g '*.ts' -g '*.tsx' || true`: no hits.
- `rg -n "mock|fake|dummy|placeholder" apps/web apps/api packages -g '*.ts' -g '*.tsx' -i || true`: test-only boundary mocks plus auth input placeholder styling/copy; no product fake state added.
- `rg -n "legacy|classic|oldUi|currentUi|newUi|useOld|useLegacy|uiVariant|featureFlag|fallbackUi" apps/web -g '*.ts' -g '*.tsx' -i || true`: negative/test legacy naming only; no UI mode added.
- `rg -n "/test|manual DTO|manualDto|fixture builder" apps packages docs -i || true`: existing docs, test assertions, local test-user tooling, and audit guardrails only; no route/manual DTO UI added.

## Verdict

Partial pass. The three allowed R8 surfaces visibly moved closer to the design reference without changing product data ownership; remaining deviations are auth/user-truth boundaries and real local workspace data differences.
