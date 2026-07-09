---
type: feat
scope: web
layers: [web]
status: completed
date: 2026-06-30
---

# Task 7: Next.js/MUI Web Shell

Status: completed
Checked At: 2026-06-30 12:13:52 CST
Scope: PersonaMemory v10 Next.js App Router and MUI web shell

## Task

Next.js/MUI web shell.

## Read

- `AGENTS.md` provider gate, MUI MCP gate, module README discipline, TypeScript source comment rule, testing policy, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/product/PRD_v10.md` sections 0-4, 9, and 10.
- `docs/persona_memory_v10/architecture/00-system-overview.md` sections 1-11.
- `docs/persona_memory_v10/architecture/09-testing-quality-gates.md` sections 2, 4.2, 11, 12, and 13.
- `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md` sections 1-7 and the Web/MUI acceptance row.
- `docs/reference/comment_example.py`.
- `specs/007-nextjs-mui-web-shell/spec.md`, `plan.md`, `data-model.md`, and generated `tasks.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-tasks/SKILL.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-implement/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/core_template/README.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/migration-report.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for Next.js/MUI web shell architecture
- source docs to audit: `docs/persona_memory_v10/product/PRD_v10.md`, `docs/persona_memory_v10/architecture/00-system-overview.md`, `09-testing-quality-gates.md`, and `11-technical-stack-and-preflight.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no legacy architecture source was migrated

## Implement

- `.specify/feature.json`
- `package.json`
- `pnpm-lock.yaml`
- `eslint.config.mjs`
- `apps/web/package.json`
- `apps/web/README.md`
- `apps/web/tsconfig.json`
- `apps/web/next-env.d.ts`
- `apps/web/next.config.mjs`
- `apps/web/app/globals.css`
- `apps/web/app/layout.tsx`
- `apps/web/app/page.tsx`
- `apps/web/app/roles/page.tsx`
- `apps/web/app/profile/page.tsx`
- `apps/web/app/chat/page.tsx`
- `apps/web/src/index.ts`
- `apps/web/src/shell/AppShell.tsx`
- `apps/web/src/shell/read-model.ts`
- `apps/web/src/shell/theme.ts`
- `specs/007-nextjs-mui-web-shell/spec.md`
- `specs/007-nextjs-mui-web-shell/plan.md`
- `specs/007-nextjs-mui-web-shell/data-model.md`
- `specs/007-nextjs-mui-web-shell/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Environment key presence | pass: DB/Redis/provider/object-store keys present without printing secrets; `AUTH_SECRET` missing and auth is deferred |
| MUI MCP | attempted twice; `mui_mcp` tools were not exposed in the current Codex tool session, so conservative installed MUI component APIs were validated by `next build` |
| Spec Kit subtask list | pass: `specs/007-nextjs-mui-web-shell/tasks.md` with T001-T022 |
| Next.js App Router | pass: `/`, `/roles`, `/profile`, and `/chat` compile as static App Router pages |
| MUI baseline | pass: shared theme, app shell, navigation, cards, chips, buttons, and icons compile against installed MUI v9 types |
| Workspace shell | pass: root route renders navigation to role/profile/chat surfaces |
| Role/profile/chat routes | pass: read-only shell routes exist and use shell selectors |
| No browser-side manual DTO synthesis | pass: route state comes from `src/shell/read-model.ts`, not product DTO construction forms |
| No `/test` route | pass: source scans return no matches in web implementation files |
| Free custom text input | pass: no custom input, `TextField`, `textarea`, `contentEditable`, or browser prompt usage in web implementation files |
| Module README current | pass for `apps/web` |
| TypeScript file leading comments | pass |
| Provider availability | not required; this slice does not execute provider-backed behavior |
| Playwright | not required; this slice has no free custom text input flow |

## Commands Run

```bash
tool_search mui_mcp useMuiDocs fetchDocs MUI documentation
tool_search useMuiDocs fetchDocs @mui/mcp @mui/material @mui/icons-material
.specify/scripts/bash/setup-tasks.sh --json
pwd
find . -maxdepth 2 \( -name package.json -o -name pnpm-lock.yaml -o -name pnpm-workspace.yaml -o -name .nvmrc -o -name .node-version \) -print
node -v
pnpm -v
docker compose ps
pnpm install --frozen-lockfile
pnpm add --filter @persona-memory/web next react react-dom @mui/material @mui/icons-material @emotion/react @emotion/styled
pnpm add --filter @persona-memory/web -D @types/react @types/react-dom
pnpm web:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps/web/app apps/web/src apps/web/package.json apps/web/next.config.mjs apps/web/tsconfig.json -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" apps/web/app apps/web/src apps/web/package.json apps/web/next.config.mjs apps/web/tsconfig.json
rg -n "<input|TextField|textarea|contentEditable|prompt\(" apps/web/app apps/web/src -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/007-nextjs-mui-web-shell apps/web docs/core
git diff --check -- docs specs/007-nextjs-mui-web-shell apps/web package.json pnpm-lock.yaml eslint.config.mjs
```

## Test Results

- `pnpm install --frozen-lockfile`: pass.
- `pnpm web:check`: pass; routes `/`, `/chat`, `/profile`, and `/roles` prerender as static pages.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 5 test files and 24 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in web implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in web implementation files.
- Free custom text input scan: no matches in web implementation files, so no Playwright free-input policy exception is needed.
- Architecture migration source-reference scan: no legacy archive/core references found for this Task 7 boundary.

## Unresolved Blockers / Follow-Up

1. Task 8 must add workspace/source import/canonicalization before the shell can show data-backed source state.
2. Auth/session guards are intentionally deferred because `AUTH_SECRET` is not configured in local env and no auth route contract exists yet.
3. Provider-backed Persona Chat remains deferred to later DeepAgent/profile-tool slices; Task 7 does not execute provider calls.
4. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 7.
