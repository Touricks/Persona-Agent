---
type: feat
scope: infra
layers: [infra]
status: completed
date: 2026-06-30
---

# Task 1: Monorepo and Stack Foundation

Status: completed
Checked At: 2026-06-30 01:50:24 CST
Scope: Minimal pnpm workspace foundation for PersonaMemory v10

## Task

Monorepo and stack foundation.

## Read

- `docs/persona_memory_v10/product/PRD_v10.md` section 2.4 and section 10.G.
- `docs/persona_memory_v10/architecture/00-system-overview.md` sections 1-11.
- `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md` sections 1-7.
- `docs/persona_memory_v10/architecture/10-codex-implementation-playbook.md` sections 1-5.
- `AGENTS.md` module README discipline, TypeScript source comment rule, provider gate, and validation policy.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md` plus its local template/report references, already loaded during Task 0.

## Architecture Migration Routing Decision

- current task type: readiness check / foundation synchronization
- source docs to audit: `docs/persona_memory_v10/product/PRD_v10.md`, `docs/persona_memory_v10/architecture/00-system-overview.md`, `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no legacy architecture source was migrated

## Implement

- `.gitignore`
- `package.json`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `tsconfig.json`
- `eslint.config.mjs`
- `apps/web/{README.md,package.json,tsconfig.json,src/index.ts}`
- `apps/api/{README.md,package.json,tsconfig.json,src/index.ts}`
- `apps/worker/{README.md,package.json,tsconfig.json,src/index.ts}`
- `packages/contracts/{README.md,package.json,tsconfig.json,src/index.ts}`
- `packages/db/{README.md,package.json,tsconfig.json,src/index.ts}`
- `packages/persona-core/{README.md,package.json,tsconfig.json,src/index.ts}`
- `packages/provider-surface/{README.md,package.json,tsconfig.json,src/index.ts}`
- `packages/deepagent-runtime/{README.md,package.json,tsconfig.json,src/index.ts}`
- `packages/object-store/{README.md,package.json,tsconfig.json,src/index.ts}`

The TypeScript entrypoints are inert module markers only. They exist to validate the workspace and do not implement runtime behavior, fake services, mocks, or product shortcuts.

## Dependency Decisions

| Package | Location | Why |
|---|---|---|
| `typescript` | root dev dependency | Required TypeScript compiler for `pnpm typecheck`. |
| `vitest` | root dev dependency | Required test runner selected by the v10 stack. |
| `eslint` | root dev dependency | Required lint gate. |
| `@eslint/js` | root dev dependency | ESLint recommended JavaScript rules for flat config. |
| `typescript-eslint` | root dev dependency | ESLint parser and recommended TypeScript rules. |

No runtime framework dependency was added in Task 1. Next.js, MUI, Fastify, Drizzle, BullMQ, MinIO/S3 SDKs, Zod, and DeepAgent dependencies should be added in their owning task slices with explicit dependency records.

## Module README Discipline

Every direct module under `apps/` and `packages/` now has a local `README.md` that lists current code files, implemented business logic, dependencies, and consumers.

Every TypeScript source file added under `apps/` and `packages/` starts with a leading comment. No functions were added in this task.

## Acceptance

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass |
| `pnpm typecheck` | pass |
| `pnpm test` | pass; no test files yet, `--passWithNoTests` used |
| `pnpm lint` | pass |
| direct module README coverage | pass |
| leading comment check for added TypeScript source files | pass |
| implementation TODO/FIXME/stub/placeholder/mock/fake/dummy scan | pass: no matches in `apps/` or `packages/` TypeScript files |
| direct BullMQ construction scan | pass: no matches |
| deprecated PersonaMemory term scan | docs-only matches for explicit removals/check commands; no implementation matches |
| `git diff --check` | pass |
| Playwright UX validation | not applicable; no UI surface exists yet |
| provider availability | not required by this slice; Task 0 provider check passed |

## Commands Run

```bash
pnpm add -Dw typescript vitest eslint @eslint/js typescript-eslint
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm lint
git diff --check
for dir in apps/* packages/*; do [ -d "$dir" ] || continue; [ -f "$dir/README.md" ] || printf 'missing README: %s\n' "$dir"; done
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "PersonaSnapshot|EvidenceGap\[\]|direct \| applied \| bounded \| no_answer|/test" apps packages docs -g '*.ts' -g '*.tsx' -g '*.md'
rg -n "new Queue\(|new Worker\(|new QueueEvents\(" apps packages -g '*.ts'
for file in $(find apps packages -type f \( -name '*.ts' -o -name '*.tsx' \) | sort); do first=$(sed -n '1p' "$file"); case "$first" in '//'*) ;; *) printf 'missing leading comment: %s\n' "$file" ;; esac; done
```

## Remaining Blockers / Follow-Up

1. No product runtime is implemented yet; Task 2 should add contracts and DTOs before API, DB, worker, or UI behavior.
2. `corepack` is still unavailable in this shell. The repository now pins `packageManager: pnpm@9.15.4` and current global `pnpm 9.15.4` satisfies it.
3. Root Node engine is set to `>=22.0.0 <26` to match the current `node v25.9.0` preflight. Future team-wide Node policy can tighten this if needed.
4. `.env.example` still lacks provider keys; provider docs or example env can be updated in a setup/docs slice if desired.

