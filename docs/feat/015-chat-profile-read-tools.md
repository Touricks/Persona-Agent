---
type: feat
scope: chat
layers: [contracts,infra]
status: completed
date: 2026-06-30
---

# Task 15: Persona Chat Profile Read Tools

Status: passed
Checked At: 2026-06-30 14:26:37 CST
Scope: PersonaMemory v10 Persona Chat string profile read tools

## Task

Persona Chat profile read tools.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/product/PRD_v10.md` section 8 Persona Chat.
- `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md` sections 1-5 and 9-11.
- `docs/persona_memory_v10/architecture/08-prompt-tool-surface-registry.md` sections 1-4 and 6-8.
- `specs/015-persona-chat-profile-read-tools/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for Persona Chat profile read tool architecture
- source docs to audit: `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md` and `08-prompt-tool-surface-registry.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no archived architecture source was migrated

## Implement

- `.specify/feature.json`
- `package.json`
- `pnpm-lock.yaml`
- `packages/contracts/README.md`
- `packages/contracts/src/chat.ts`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/db/README.md`
- `packages/db/package.json`
- `packages/db/src/index.ts`
- `packages/db/src/persona-chat-read-repository.ts`
- `packages/db/src/persona-chat-read-repository.test.ts`
- `packages/deepagent-runtime/README.md`
- `packages/deepagent-runtime/package.json`
- `packages/deepagent-runtime/src/index.ts`
- `packages/deepagent-runtime/src/profile-read-tools.test.ts`
- `packages/provider-surface/README.md`
- `packages/provider-surface/src/index.ts`
- `specs/015-persona-chat-profile-read-tools/spec.md`
- `specs/015-persona-chat-profile-read-tools/plan.md`
- `specs/015-persona-chat-profile-read-tools/data-model.md`
- `specs/015-persona-chat-profile-read-tools/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Provider gate | not applicable: Task 15 adds read tools and no provider transport |
| Spec Kit subtask list | pass: `specs/015-persona-chat-profile-read-tools/tasks.md` with T001-T014 |
| Contract parsers | pass: profile read input/output schemas parse role, relationship, topic, and string block wrapper contracts |
| Provider surface alignment | pass: profile read output parser refs point to `ProfileReadToolOutput` |
| DB read repository | pass: reads workspace roles, active-head role blocks, explicit commit blocks, relationship blocks, and topic blocks as strings |
| No raw PersonaDocument | pass: implementation reads `persona_profile_blocks` and does not query `persona_documents` |
| DeepAgent runtime binding | pass: profile read tools are registered read-only Persona Chat surfaces with contract input/output parsing |
| Module README current | pass for `packages/contracts`, `packages/db`, `packages/deepagent-runtime`, and `packages/provider-surface` |
| TypeScript file leading comments | pass for added/edited TypeScript files |
| Free custom text input | not applicable; no web UI was added or changed in this slice |

## Commands Run

```bash
.specify/scripts/bash/setup-tasks.sh --json
pnpm install --lockfile-only
pnpm install --offline
pnpm contracts:check
pnpm provider-surface:check
pnpm db:check
pnpm deepagent-runtime:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" packages/contracts/src packages/db/src/persona-chat-read-repository.ts packages/deepagent-runtime/src packages/provider-surface/src -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" packages/contracts/src packages/db/src/persona-chat-read-repository.ts packages/deepagent-runtime/src packages/provider-surface/src -g '!*.test.ts'
rg -n "fetch\\(|/responses|TEXT_API_KEY|TEXT_BASE_URL|TEXT_ENDPOINT_ID|Authorization|Bearer" packages/db/src/persona-chat-read-repository.ts packages/deepagent-runtime/src packages/contracts/src/chat.ts packages/provider-surface/src/index.ts -g '!*.test.ts' -i
rg -n "INSERT\\s+INTO|UPDATE\\s+|DELETE\\s+FROM|persona_documents|personaDocument|PersonaDocument" packages/db/src/persona-chat-read-repository.ts packages/deepagent-runtime/src/index.ts -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/015-persona-chat-profile-read-tools packages/contracts packages/db packages/deepagent-runtime packages/provider-surface -g '!docs/logs/task_summary/015-persona-chat-profile-read-tools.md'
```

## Test Results

- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm provider-surface:check`: pass, 1 test file and 6 tests.
- `pnpm db:check`: pass, 5 test files and 20 tests.
- `pnpm deepagent-runtime:check`: pass, 1 test file and 3 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 12 test files and 63 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider transport scan: expected existing `TEXT_ENDPOINT_ID` metadata matches in `packages/provider-surface/src/index.ts`; no fetch, `/responses`, authorization, or secret usage in Task 15 read-tool code.
- Write/raw-document scan: no insert/update/delete SQL and no `persona_documents` or PersonaDocument reads in `packages/db/src/persona-chat-read-repository.ts` or `packages/deepagent-runtime/src/index.ts`.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 15 boundary.

## Unresolved Blockers / Follow-Up

1. Task 16 must add reply-status toolcall enforcement before final Persona Chat response generation.
2. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 15.
