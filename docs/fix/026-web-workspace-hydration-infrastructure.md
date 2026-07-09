---
type: fix
scope: web
layers: [web,infra]
status: completed
date: 2026-06-30
---

# Task 026 Summary: Workbench Landing Hydration Infrastructure

Date: 2026-06-30

## Scope

- Fixed Next.js App Router + MUI/Emotion hydration infrastructure for `/`.
- Added the MUI App Router cache provider for Next.js 16.
- Moved shell theme ownership from `AppShell` into a single root client provider boundary.
- Added a Playwright hydration check script.
- Wrote the full implementation report at `docs/persona_memory_v10/architecture/workspace-module/report/phase5.md`.

## Files Changed

- `package.json`
- `pnpm-lock.yaml`
- `apps/web/package.json`
- `apps/web/README.md`
- `apps/web/app/layout.tsx`
- `apps/web/app/providers.tsx`
- `apps/web/scripts/check-hydration.ts`
- `apps/web/src/shell/AppShell.tsx`
- `docs/persona_memory_v10/architecture/workspace-module/report/phase5.md`
- `docs/logs/task_summary/026-workspace-hydration-infrastructure.md`

## Validation

- `pnpm typecheck`, `pnpm test`, and `pnpm lint` are blocked by global pnpm `11.7.0` because the repo requires `>=9.15.4 <10`.
- `npx -y pnpm@9.15.4 typecheck`: passed.
- `npx -y pnpm@9.15.4 test`: passed, 20 files and 118 tests.
- `npx -y pnpm@9.15.4 lint`: passed.
- `npx -y pnpm@9.15.4 web:check`: passed.
- `npx -y pnpm@9.15.4 web:hydration-check`: passed.
- `PERSONA_SIMULATE_HTML_EXTENSION_ATTR=1 npx -y pnpm@9.15.4 web:hydration-check`: passed.
- `git diff --check`: passed.

## Notes

- `AppRouterCacheProvider` is imported from `@mui/material-nextjs/v16-appRouter`.
- `ThemeProvider` is no longer instantiated in `AppShell`.
- `suppressHydrationWarning` is used only on `<html>` for extension-injected attributes.
- Workbench Landing still renders API timestamps as raw ISO strings for stable initial markup.
- Workbench Landing create, select, bulk delete, and cleanup smoke passed after the provider move.
