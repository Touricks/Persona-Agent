# 02 — R2 Import and Roles / Speaker Binding

You are executing PersonaMemory UI Migration R2: Import and Roles / Speaker Binding Design-Parity Sprint.

Use `00_universal_design_parity_contract.md`.

Do not start this sprint unless R1.5 passed.

## Routes in Scope

- `/workspaces/[workspaceId]/import`
- `/workspaces/[workspaceId]/roles`

## Design Sources

Read relevant sections and surrounding context from:

- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
- local imports, especially `support.js`

Locate sections using anchors, not stale line numbers only:

```bash
rg -n "Import|source|dropzone|Feishu|canonical|transcript|Role Registry|Roles / Binding|Binding|target|context|other|speaker" docs/reference/UI_design/project/PersonaMemory\ Observatory.dc.html
```

Then read the surrounding sections top-to-bottom.

## Pre-implementation Route Composition Audit

Before coding, report:

- active route file for import;
- active visual component for import;
- old import visual body to retire;
- import data hooks/API clients to preserve;
- active route file for roles;
- active visual component for roles;
- old roles visual body to retire;
- roles data hooks/API clients to preserve;
- target design sections.

## Objective

Replace the current Import and Roles visible page compositions with Observatory-aligned designs while preserving existing Product API behavior.

This means the route must not render `ImportConversationPage` or `RoleRegistryPage` as old visual bodies after this sprint, unless those names are refactored into Observatory components and no longer contain old page composition.

## Visual Targets

### Import

- dark glass import panel;
- glowing dropzone / source entry surface;
- source format tabs or segmented controls;
- filename / source kind / raw transcript input;
- monospace transcript textarea;
- result panel with source id, speaker count, message count, warnings when available;
- next actions to Roles / Binding and Trace if available;
- Observatory loading/empty/error/result states.

### Roles / Binding

- Role Registry with clear target/context grouping;
- pending sources and processed source history;
- accordion/panel structure;
- per-source speaker binding grid;
- decision chips/cards for:
  - bind existing target;
  - create new target;
  - bind existing context;
  - create new context;
  - other;
- target/context/other explanation in user-facing copy;
- processed source lock/read-only styling.

## Data/API Constraints

- Preserve existing import API.
- Preserve existing source/speaker/binding/role APIs.
- Do not create fake speakers, fake sources, fake processed status, or fake binding completion.
- Do not change speaker decision semantics.
- `other` is excluded from profile memory.
- `context` may only be relationship counterpart.
- Only `target` can own PersonaDocument.
- Raw text may appear only as an import input or explicit transcript import input, not as product memory display.

## Implementation Priority

1. Read design and map DOM sections to React/MUI components.
2. Replace visual composition.
3. Reuse existing data hooks/API clients.
4. Add only minimal client helpers if needed.
5. Do not expand backend unless the page cannot truthfully render.

## Current UI Decommission

Stop rendering old Import and Roles visual compositions from active routes.

Final response must list:

- old import component retired/no longer active;
- old roles component retired/no longer active;
- data hooks/API clients preserved;
- any temporary coexistence, with reason and deadline. Temporary coexistence is a failure unless explicitly blocked and reported.

## Acceptance Checklist

- [ ] Import route visually matches target dark Observatory import page.
- [ ] Roles route visually matches target Role Registry / Binding section.
- [ ] Active routes no longer render old Import/Roles body composition.
- [ ] All five decisions are present and mapped to real contract values.
- [ ] No old light page section remains below or beside the target UI.
- [ ] Loading/empty/error/result states are Observatory-styled.
- [ ] Raw text appears only as import input, not as product memory display.
- [ ] No fake speakers/sources/processed state/binding completion.

## Checks

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check

rg -n "mock|fake|dummy|placeholder" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "bind_existing_target|create_new_target|bind_existing_context|create_new_context|other" apps packages -g '*.ts' -g '*.tsx'
rg -n "legacy|classic|oldUi|currentUi|uiVariant|fallbackUi" apps/web -g '*.ts' -g '*.tsx' -i || true
rg -n "ImportConversationPage|RoleRegistryPage" apps/web/app apps/web/src -g '*.ts' -g '*.tsx'
```

## Browser Evidence

Capture screenshots for:

- `/workspaces/[workspaceId]/import`
- `/workspaces/[workspaceId]/roles`

## Stop Gate

Do not continue to R3 if either scoped route still renders old visual body composition, if product-like data is fake/hardcoded, or if checks fail due to this sprint.
