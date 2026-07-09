---
type: feat
scope: roles
layers: [api,db,contracts]
status: completed
date: 2026-06-30
---

# Task 9: Role Registry and Per-Source Speaker Binding

Status: completed
Checked At: 2026-06-30 13:00:08 CST
Scope: PersonaMemory v10 workspace role registry, role class policy, source speaker listing, and per-source speaker binding

## Task

Role Registry and per-source Speaker Binding.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/product/PRD_v10.md` sections 3.2-3.5, 4, 5.1, 6 memory update trigger, and 10 workspace/source/role gates.
- `docs/persona_memory_v10/architecture/01-contracts-dto.md` sections 1-3 and consumer matrix rows for `SourceSpeaker`, `WorkspaceRole`, and `SpeakerRoleBinding`.
- `docs/persona_memory_v10/architecture/02-persistence-postgres.md` sections 4.1, 4.2, 9 transaction boundaries, and repository expectations.
- `specs/009-role-registry-speaker-binding/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-tasks/SKILL.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-implement/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/core_template/README.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/migration-report.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for role registry and speaker binding architecture
- source docs to audit: `docs/persona_memory_v10/product/PRD_v10.md`, `01-contracts-dto.md`, `02-persistence-postgres.md`, `09-testing-quality-gates.md`, and `11-technical-stack-and-preflight.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no archived architecture source was migrated

## Implement

- `.specify/feature.json`
- `apps/api/README.md`
- `apps/api/src/api.test.ts`
- `apps/api/src/app.ts`
- `apps/api/src/index.ts`
- `apps/api/src/openapi.ts`
- `apps/api/src/role-binding-service.ts`
- `apps/api/src/routes/roles.ts`
- `packages/contracts/README.md`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/source-role.ts`
- `packages/db/README.md`
- `packages/db/package.json`
- `packages/db/src/index.ts`
- `packages/db/src/role-repository.ts`
- `packages/db/src/role-repository.test.ts`
- `specs/009-role-registry-speaker-binding/spec.md`
- `specs/009-role-registry-speaker-binding/plan.md`
- `specs/009-role-registry-speaker-binding/data-model.md`
- `specs/009-role-registry-speaker-binding/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Environment key presence | pass: provider keys were inspected during current goal preflight without printing secrets; no provider endpoint is used in Task 9 |
| Spec Kit subtask list | pass: `specs/009-role-registry-speaker-binding/tasks.md` with T001-T030 |
| Role registry | pass: API and repository tests create, list, and update workspace roles |
| Role class policy | pass: `target`, `context`, and `other` remain user-action DTO/API fields and DB rows; no LLM-facing DTO owns role class |
| Source speaker listing | pass: API returns source-local speakers and binding rows for imported source documents |
| Binding actions | pass: `bind_existing`, `create_new`, `unknown`, and `ignore` are covered in repository/API tests |
| Binding invariant | pass: rebinding updates the current confirmed row so each source speaker has at most one confirmed binding |
| Profile memory boundary | pass: no PersonaDocument, PersonaVersionCommit, PersonaHead, extraction, or provider behavior is introduced |
| Module README current | pass for `apps/api`, `packages/contracts`, and `packages/db` |
| TypeScript file leading comments | pass for added/edited TypeScript files |
| Free custom text input | not applicable; no web UI was added or changed in this slice |

## Commands Run

```bash
.specify/scripts/bash/setup-tasks.sh --json
pnpm typecheck
pnpm contracts:check
pnpm db:check
pnpm api:check
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps/api/src packages/contracts/src packages/db/src -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" apps/api/src packages/contracts/src packages/db/src -g '!*.test.ts'
rg -n "TEXT_BASE_URL|TEXT_ENDPOINT_ID|TEXT_API_KEY|/responses|fetch\(|provider" apps/api/src/role-binding-service.ts apps/api/src/routes/roles.ts packages/db/src/role-repository.ts packages/contracts/src/source-role.ts -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/009-role-registry-speaker-binding apps/api packages/contracts packages/db docs/logs/task_summary/009-role-registry-speaker-binding.md
```

## Test Results

- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm db:check`: pass, 3 test files and 7 tests.
- `pnpm api:check`: pass, 1 test file and 10 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 8 test files and 36 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider-backed behavior scan: no role or binding implementation calls provider endpoints.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 9 boundary.

## Unresolved Blockers / Follow-Up

1. Task 10 must add the profile build workflow skeleton that consumes source documents, speaker bindings, and role classes.
2. Role suggestion, merge/split, and relationship map automation remain future work; Task 9 implements user-confirmed operations only.
3. Auth/session guards remain deferred because `AUTH_SECRET` is not configured in local env and no auth route contract exists yet.
4. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 9.
