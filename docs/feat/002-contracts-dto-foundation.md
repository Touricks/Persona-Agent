---
type: feat
scope: contracts
layers: [contracts]
status: completed
date: 2026-06-30
---

# Task 2: Contracts and DTOs

Status: completed
Checked At: 2026-06-30 10:59:22 CST
Scope: PersonaMemory v10 contracts package

## Task

Contracts and DTOs.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, and validation policy.
- `docs/persona_memory_v10/product/PRD_v10.md` sections 2.1-2.4, 3.1-3.5, 6.1-6.6, 8.1-8.4, 10.B-10.H, and 11.
- `docs/persona_memory_v10/architecture/01-contracts-dto.md` sections 1-10.
- `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md` sections 1-7, already used as the preflight gate.
- `specs/002-contracts-dto/spec.md`, `plan.md`, `data-model.md`, and generated `tasks.md`.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/core_template/README.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/migration-report.md`.

## Architecture Migration Routing Decision

- current task type: readiness check / contract implementation synchronization
- source docs to audit: `docs/persona_memory_v10/product/PRD_v10.md`, `docs/persona_memory_v10/architecture/01-contracts-dto.md`, `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no legacy architecture source was migrated

## Implement

- `.specify/feature.json`
- `.gitignore`
- `packages/contracts/package.json`
- `packages/contracts/README.md`
- `packages/contracts/src/core.ts`
- `packages/contracts/src/source-role.ts`
- `packages/contracts/src/profile-build.ts`
- `packages/contracts/src/persona-document.ts`
- `packages/contracts/src/version.ts`
- `packages/contracts/src/chat.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/index.ts`
- `pnpm-lock.yaml`
- `specs/002-contracts-dto/spec.md`
- `specs/002-contracts-dto/plan.md`
- `specs/002-contracts-dto/data-model.md`
- `specs/002-contracts-dto/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Spec Kit subtask list | pass: `specs/002-contracts-dto/tasks.md` with T001-T018 |
| Zod schemas and inferred TypeScript types | pass |
| DTO parser tests | pass |
| LLM-facing DTO width tests | pass |
| Forbidden backend-owned field rejection tests | pass |
| Backend field ownership coverage tests | pass |
| Deprecated DTO export test | pass |
| Module README current | pass |
| TypeScript file leading comments | pass |
| Provider availability | not required; this slice does not execute provider-backed behavior |
| MUI MCP | not required; this slice has no MUI UI surface |

## Commands Run

```bash
.specify/scripts/bash/setup-tasks.sh --json
.specify/scripts/bash/check-prerequisites.sh --json --require-tasks --include-tasks
pnpm add --filter @persona-memory/contracts zod
pnpm test
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "PersonaSnapshot|EvidenceGap\[\]|PersonaAnswerMode|direct\s*\|\s*applied\s*\|\s*bounded\s*\|\s*no_answer|/test" apps packages docs specs -g '*.ts' -g '*.tsx' -g '*.md'
rg -n "export .*PersonaSnapshot|export .*EvidenceGap|export .*PersonaAnswerMode|type PersonaSnapshot|type EvidenceGap|type PersonaAnswerMode|const PersonaSnapshot|const EvidenceGap|const PersonaAnswerMode" packages/contracts/src
rg -n "new Queue\(|new Worker\(|new QueueEvents\(" apps packages -g '*.ts'
```

## Test Results

- `pnpm install --frozen-lockfile`: pass.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 1 test file and 6 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in implementation files.
- Direct BullMQ construction scan: no matches.
- Deprecated DTO term scan: matches are explicit removal docs, Task 0/1 logs, Task 2 negative tests, and README wording that says the names are intentionally not exported. A narrower export scan returned no matches under `packages/contracts/src`.

## Unresolved Blockers / Follow-Up

1. Task 3 must add PostgreSQL + Drizzle persistence and migration parity before repositories or durable product truth exist.
2. Queue, API, provider, DeepAgent, object-store, and UI slices remain unimplemented.
3. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 2.

