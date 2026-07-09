# 01 — R1.5 Observatory Shell and Workspace Home Parity Fix

You are executing PersonaMemory UI Migration R1.5: Observatory Shell and Workspace Home Parity Fix.

Use `00_universal_design_parity_contract.md`.

This is a targeted rework sprint, not a full rollback and not a new module sprint.

## Context
This work has been implemented partially in the last turn. Your task is check if Acceptance Checklist is reached. If not, reread the task list shown on this file.

The previous R1 result is partially accepted:

- `/` and `/workspaces/[workspaceId]` render new Observatory compositions directly.
- No legacy/new toggle was found.
- No prototype-local product state was copied.

But R1 is not accepted as complete because:

- Workspace Home differs substantially from `PersonaMemory Observatory.dc.html`.
- Shell status chips still have hardcoded readiness fallbacks.
- Active deep module routes still render existing module bodies inside the new shell.
- The claim that the shell is implemented is not yet strong enough for continuing module migration.

## Scope

Only update:

- `/`
- `/workspaces/[workspaceId]`
- shared Observatory `AppShell` / `WorkspaceShell`
- shared shell primitives / status chips / module cards
- workspace summary/status display logic if needed
- sprint log/evidence docs

Do not migrate:

- Import body
- Roles body
- Profile Build body
- Profile Preview body
- Chat body
- Trace body

Those are R2–R6.

## Design Sources

Read in full before coding:

- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
- `docs/reference/UI_design/project/PersonaMemory Landing.dc.html`
- all local imports, especially `support.js`

Focus sections:

- Workbench catalog: `Your workspaces`, `New workspace`, workspace cards.
- Workspace shell: Back to Workbench, workspace identity card, module nav.
- Workspace Home: workspace metadata, orbital identity, module cards, activity feed.

Do not rely on stale line numbers only. Use `rg` anchors and inspect surrounding HTML/CSS.

## Pre-implementation Gap List Required

Before coding, write a short gap list in the final response and sprint log:

- shell gaps;
- Workbench gaps;
- Workspace Home gaps;
- hardcoded status/data truth gaps;
- old visual components still active in scoped routes.

## Tasks

### 1. Shell parity

Make the shared shell closely match the Observatory target:

- fixed desktop sidebar;
- brand block;
- workspace identity block;
- module nav;
- active nav treatment;
- footer representation copy;
- responsive mobile nav if current patterns support it.

Status rules:

- Shell route status chips must be data-backed when `moduleStates` exists.
- If `moduleStates` is missing, display `unknown`, `not available`, or no status chip.
- Do not default any product-like status to `ready`.

### 2. Workbench `/`

Preserve real workspace API data.

Improve parity with target Workbench:

- heading area;
- top-right actions;
- workspace constellation cards;
- selection/delete affordance;
- empty/loading/error panels.

If only one real workspace exists, do not create fake cards. Use target-style empty space or a decorative non-product constellation guide.

### 3. Workspace Home `/workspaces/[workspaceId]`

Rework composition toward target IA:

- breadcrumb / workspace title / metadata at top;
- central orbital workspace identity;
- module card grid;
- recent activity panel;
- next actions integrated in target style, not as a large unrelated hero card.

Avoid a giant bordered generic hero container if the target design does not use it.

Module cards must use data-backed records/attention/status where available. Missing activity must render a target-style empty state, not fake events.

### 4. Data truth cleanup

Remove hardcoded product-like readiness/status:

- no hardcoded `ready` in Workbench cards unless API/read model provides it;
- no shell fallback statuses that imply readiness;
- optional counts must not silently become claims. If absent, use `—`, `unknown`, explicit empty, or hide the metric.

### 5. Current UI decommission

Confirm:

- `/` does not render old visual page composition.
- `/workspaces/[workspaceId]` does not render old visual page composition.
- Deep routes may still render old module bodies after R1.5, but do not claim they are migrated.
- Document deep routes as pending R2–R6.

## Acceptance Checklist

Global shell:

- [ ] Desktop sidebar matches Observatory target closely.
- [ ] Active nav state is visually clear.
- [ ] Sidebar status chips are data-backed or absent/unknown.
- [ ] No hardcoded `ready` fallback for product-like status.
- [ ] Shell does not expose legacy/current/new UI modes.

Workbench:

- [ ] `/` visually matches target Workbench direction.
- [ ] Workspace cards are constellation/glass cards.
- [ ] Top actions match target style.
- [ ] Single-workspace state does not look broken or fake.
- [ ] No fake workspace data.

Workspace Home:

- [ ] `/workspaces/[workspaceId]` visually matches target Workspace Home more closely than R1.
- [ ] No oversized generic hero panel unless present in the design source.
- [ ] Workspace metadata, orbital identity, module cards, and activity panel are placed according to target IA.
- [ ] Module statuses are data-backed or unknown.
- [ ] Recent activity is data-backed or an explicit empty state.

No dual UI:

- [ ] `/` and `/workspaces/[workspaceId]` do not render the old page composition.
- [ ] No old UI appears below, beside, or behind the new UI.
- [ ] No feature flag, query param, or toggle exposes old UI.

## Checks

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check

rg -n "hardcoded.*ready|status: ['\"]ready['\"]|label: ['\"]ready['\"]|\\bready\\b" apps/web/src/shell apps/web/src/workspaces -g '*.ts' -g '*.tsx' -i
rg -n "legacy|classic|oldUi|currentUi|newUi|useOld|useLegacy|uiVariant|featureFlag|fallbackUi" apps/web -g '*.ts' -g '*.tsx' -i || true
rg -n "mock|fake|dummy|placeholder" apps packages -g '*.ts' -g '*.tsx' -i
```

## Browser Evidence

Capture screenshots for:

- `/`
- `/workspaces/[workspaceId]`

## Stop Gate

Do not start R2 unless R1.5 passes:

- shell parity;
- Workbench parity;
- Workspace Home parity;
- no hardcoded product-like readiness/status;
- no old UI composition for the two scoped routes;
- checks pass or only unrelated pre-existing blockers are documented.

Final response must explicitly say whether R2 is safe to start.
