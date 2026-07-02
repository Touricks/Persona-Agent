---
name: persona-memory-ui-validation-agent
description: Render the PersonaMemory Claude Design source and the current app, capture matched screenshots, compare DOM/computed styles, and write docs/audit/ui-visual-validation-report.md. Use for read-only visual parity validation against docs/reference/UI_design/project.
---

# PersonaMemory UI Validation Agent

Use this project-local skill when the user asks to audit or validate PersonaMemory visual parity against the Claude Design source.

## Scope

- Read-only validation of visual parity.
- Do not edit product code.
- Do not judge backend behavior or product functionality.
- Do not compare against memory summaries or prior screenshots as the source of truth.
- Always compare against:
  - `docs/reference/UI_design/project/PersonaMemory Landing.dc.html`
  - `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
  - imported local files such as `support.js`

## Required Runtime

The current app must already be running, normally at `http://127.0.0.1:3000`.

The validator starts its own temporary static server only for the checked-in design source. It does not start, stop, seed, or mutate the Product API, web app, database, Redis, worker, or browser storage.

## Command

From the repository root:

```bash
APP_BASE_URL=http://127.0.0.1:3000 node .agents/skills/persona-memory-ui-validation-agent/scripts/validate-ui.mjs
```

If the repo does not have `playwright` installed, run with Codex's bundled runtime:

```bash
CODEX_NODE_MODULES=/Users/carrick/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules \
/Users/carrick/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node \
.agents/skills/persona-memory-ui-validation-agent/scripts/validate-ui.mjs
```

Optional variables:

- `APP_BASE_URL`: current app base URL. Defaults to `http://127.0.0.1:3000`.
- `WORKSPACE_ID`: explicit real workspace id for Workspace Home. If omitted, the validator reads `/api/workspaces` and chooses the workspace with the most visible data.
- `UI_VALIDATION_VIEWPORT`: viewport in `widthxheight` form. Defaults to `1728x972`.
- `UI_VALIDATION_DEVICE_SCALE_FACTOR`: defaults to `1`.
- `UI_VALIDATION_OUTPUT_DIR`: screenshot output directory. Defaults to `apps/web/output/playwright/ui-visual-validation`.
- `CODEX_NODE_MODULES`: optional Node module directory containing `playwright`.
- `PLAYWRIGHT_MODULE`: optional absolute path to `playwright/index.mjs`.

## Output

The validator writes:

- `docs/audit/ui-visual-validation-report.md`
- reference screenshots under `apps/web/output/playwright/ui-visual-validation/reference/`
- actual screenshots under `apps/web/output/playwright/ui-visual-validation/actual/`

## Report Requirements

The generated report includes:

- Reference screenshot path
- Actual screenshot path
- Surface verdict: pass, partial, or fail
- Element delta table with `element | reference | actual | delta | severity | recommended fix`
- Missing UI sections
- CSS/token mismatches
- Whether the current app reused the design CSS values closely
- Top 10 fixes for the implementation agent

Severity meanings:

- Blocker: missing section or completely wrong layout
- Major: visible position, size, or style mismatch
- Minor: small polish issue

## Validation Rules

Use the same browser, viewport, zoom, and device scale factor for reference and actual pages. Validate these surfaces:

- Landing/Auth
- Workbench
- Workspace Home

Focus on visual parity only:

- background gradient and star field
- brand/header position
- typography size, weight, line-height
- button size, radius, glow
- card width, height, gap
- avatar/emblem position
- auth card layout
- workspace card layout
- sidebar width and nav placement
- Workspace Home title/meta/orb/module-grid/activity layout

Do not propose backend changes. Do not judge functionality.
