# R8 Shared Visual Tokens And Evidence

## Parent
PersonaMemory UI Migration R8 Pixel-Parity Design Lock Sprint.

## What to Build
Adjust only shared visual tokens required by Landing/Auth, Workbench, and Workspace Home, then capture browser evidence and write the R8 audit report.

## Acceptance Criteria
- Shared changes are limited to background, stars, spacing, sidebar width, cards, chips, buttons, and typography tokens.
- Reference, before, and after screenshots are saved under `apps/web/output/playwright/`.
- `docs/audit/r8-pixel-parity-report.md` records screenshot paths, layout deltas, remaining gaps, route strategy, and auth UI-only confirmation.

## Blocked By
- Browser access to both local design HTML and local app routes.
- Required typecheck, tests, lint, diff, and guardrail scans.
