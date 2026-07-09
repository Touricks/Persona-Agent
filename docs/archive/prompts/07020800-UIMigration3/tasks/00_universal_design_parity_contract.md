# 00 — Universal Design-Parity Contract

Use this contract at the top of every PersonaMemory UI Migration sprint.

## A. Mission

You are continuing PersonaMemory UI Migration after the partial R1 Observatory shell / workbench / home rescue.

This is a **Design-Parity Rescue Sprint**, not a backend-first migration.

The goal is not to add a dark wrapper around old UI. The goal is to replace the active page composition for each route in scope with the Observatory-aligned composition from the design source, while preserving valid Product API / read-model behavior.

## B. Source Double-Check Gate

Before reading design or editing code, run:

```bash
pwd
git status --short --branch
find docs/reference/UI_design -maxdepth 5 -type f | sort
find docs/core -maxdepth 4 -type f | sort | sed -n '1,160p'
find docs/persona_memory_v10/product -maxdepth 4 -type f | sort | sed -n '1,160p'
find apps packages -maxdepth 3 -name package.json -print | sort
node -v
npx -y pnpm@9.15.4 -v
```

Verify:

- This is the PersonaMemory v10 repository.
- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html` exists.
- `docs/reference/UI_design/project/PersonaMemory Landing.dc.html` exists.
- `docs/core/` exists.
- `docs/persona_memory_v10/product/` exists.
- The repo has PersonaMemory app topology such as `apps/web`, `apps/api`, `apps/worker`, `packages/contracts`, `packages/db`, `packages/persona-core` or equivalent current names.

If any check fails, **STOP**. Do not create PersonaMemory routes, DTOs, or UI-only bridges. Ask the user to double-check the repository and document paths.

## C. Full Design Read Gate

Before the first implementation sprint in a run, read these files in full, top to bottom:

- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
- `docs/reference/UI_design/project/PersonaMemory Landing.dc.html`

Run and record line counts:

```bash
wc -l "docs/reference/UI_design/project/PersonaMemory Observatory.dc.html"
wc -l "docs/reference/UI_design/project/PersonaMemory Landing.dc.html"
```

Then read each file in chunks until EOF. Example:

```bash
sed -n '1,220p' "docs/reference/UI_design/project/PersonaMemory Observatory.dc.html"
sed -n '221,440p' "docs/reference/UI_design/project/PersonaMemory Observatory.dc.html"
# continue until EOF
```

Follow every local import / script / stylesheet / asset reference:

```bash
grep -nE "<link|<script|src=|href=|@import|url\\(" "docs/reference/UI_design/project/PersonaMemory Observatory.dc.html"
grep -nE "<link|<script|src=|href=|@import|url\\(" "docs/reference/UI_design/project/PersonaMemory Landing.dc.html"
```

Open every local imported file in full, especially:

- `docs/reference/UI_design/project/support.js`
- local CSS files if present
- shared component/design files if present

If an imported file is missing, report it and ask whether to proceed without it.

For each sprint after the first, reread the relevant design section and surrounding context before coding. Do not rely only on old notes or approximate line numbers.

## D. Ambiguity Stop Rule

If anything material is ambiguous, ask the user before implementation.

Blocking ambiguities include:

- You cannot find the primary design files.
- You cannot determine which design section maps to the active route.
- You cannot determine whether a route is in scope.
- You cannot read imported CSS/JS/assets required to understand the design.
- The current repo is not PersonaMemory v10.
- The design source conflicts with product boundaries in a way that affects visible behavior.

Do not silently choose a different design source. Do not continue with a generic dark theme. Do not continue by wrapping old UI.

## E. Replacement Contract

This is a replacement migration, not a dual-UI rollout.

For every route in scope:

- The active user-facing route must render one Observatory-aligned implementation.
- Do not keep the old/current UI as fallback, secondary tab, lower panel, hidden panel, legacy route, query-param variant, env flag, or feature flag.
- If useful data logic is trapped inside an old visual component, extract it into a hook/client/helper and stop rendering the old visual component.
- Compatibility routes are allowed only as redirects, workspace-selection blockers, or route index pages that link to the canonical split routes. They must not host the old full-page UI.

Preserve:

- Product API calls
- Zod contracts and DTO parsing
- data hooks/API clients
- repository-backed read models
- tested business behavior
- accessibility behavior compatible with the target UI

Do not preserve as visible UI:

- old light operational shell
- old route-level page composition
- old generic MUI cards
- old ID-heavy operational panels
- old status/readiness presentation
- old copy that conflicts with the design source

## F. Visual Translation Rule

Do not copy prototype-local product state or demo mutation logic.

But you may and should port visual details:

- colors
- gradients
- spacing
- border radii
- blur values
- shadows/glows
- typography scale
- panel/card geometry
- nav geometry
- chip/button styling
- decorative stars/orbits/glows

Allowed decorative-only generated visuals:

- stars
- glows
- orbit lines
- emblems
- gradients
- skeleton loaders

Forbidden fake product-like data:

- workspace/source/profile/chat/trace counts
- build status
- role/binding completion
- chat status
- trace activity
- version history
- restore result

## G. Data Truth Rule

Product-like UI fields must be one of:

1. real API/read-model/hook data;
2. explicit loading state;
3. explicit empty state;
4. explicit unknown / not available state;
5. hidden until data exists.

Do not default product-like statuses to `ready`, `completed`, `healthy`, or `success` unless the Product API/read model provides that state.

In particular:

- no hardcoded `ready` chips for workspace cards;
- no shell module readiness fallback that implies actual product readiness;
- no fake recent activity;
- no fake module counts;
- no fake chat messages;
- no fake trace events.

## H. Route Composition Audit Required Before Each Sprint

Before coding each sprint, inspect active route imports and current visual bodies.

Run targeted commands adapted to the sprint:

```bash
find apps/web/app/workspaces -maxdepth 8 -type f | sort
rg -n "import .*Page|import .*View|from ['\"].*src/" apps/web/app apps/web/src -g '*.ts' -g '*.tsx'
rg -n "AppShell|WorkspaceShell|ImportConversationPage|RoleRegistryPage|ProfileBuildPage|ProfilePreviewPage|PersonaChatPage|TraceConsole" apps/web -g '*.ts' -g '*.tsx'
```

For each route in scope, report:

- route file;
- current imported visual component;
- old visual component to retire;
- data hooks/API clients to preserve;
- target Observatory section;
- expected new component(s).

## I. Per-Sprint Stop Gate

After each sprint:

1. Run required checks.
2. Capture screenshots or report exact browser blocker.
3. Update `docs/audit/ui-migration-sprint-log.md` with route verdict, screenshot path, commands, blockers, and decommission status.
4. If typecheck/lint/test fails for reasons caused by the sprint, stop.
5. If visual parity checklist fails, stop.
6. If product-like data is hardcoded, stop.
7. If old UI remains active for the route in scope, stop.

Do not continue to the next sprint if the current sprint fails its gate.

## J. Standard Checks

Run when practical:

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check
```

Also run relevant scans:

```bash
rg -n "legacy|classic|oldUi|currentUi|newUi|useOld|useLegacy|uiVariant|featureFlag|fallbackUi" apps/web -g '*.ts' -g '*.tsx' -i || true
rg -n "mock|fake|dummy|placeholder" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "localStorage|sessionStorage" apps packages -g '*.ts' -g '*.tsx' || true
rg -n "/test|manual DTO|manualDto|fixture builder" apps packages docs/core docs/persona_memory_v10 -i || true
```

## K. Browser Evidence

Inspect available scripts:

```bash
cat package.json
cat apps/web/package.json
```

Use existing dev/browser/Playwright scripts if present. Capture screenshots for every route in scope. If browser execution is blocked by env/data/services, report the exact blocker and include code-inspection parity status.

## L. Final Response Required Sections

Every sprint final response must include:

1. Source double-check result.
2. Design read log and imports followed.
3. Pre-implementation route composition audit.
4. Ambiguities asked or assumptions made.
5. Visual facts implemented.
6. Files changed.
7. Current UI decommission summary.
8. Data/API behavior reused or changed.
9. Product-like statuses/counts data-source table.
10. Visual parity checklist.
11. Tests/commands run.
12. Screenshot/browser evidence or exact blocker.
13. Stop/continue recommendation.
