---
type: feat
scope: import
layers: [api,db,web]
status: completed
date: 2026-06-30
---

# Task 8: Workspace, Source Import, and Canonicalization

Status: completed
Checked At: 2026-06-30 12:43:09 CST
Scope: PersonaMemory v10 workspace creation, source import, raw artifact storage, canonical messages, and import quality persistence

## Task

Workspace, source import, and canonicalization.

## Read

- `AGENTS.md` provider gate, reference input rule, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/product/PRD_v10.md` source import, workspace, trace console, and no manual DTO builder sections.
- `docs/persona_memory_v10/architecture/05-profile-build-workflow.md` source normalization and trace reconstruction sections.
- `docs/persona_memory_v10/architecture/02-persistence-postgres.md` workspace, source document, source speaker, canonical message, import quality, and trace table sections.
- `docs/reference/README.md`.
- `docs/reference/input_example/feishu_input.txt`.
- `docs/reference/comment_example.py`.
- `specs/008-workspace-source-import-canonicalization/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-tasks/SKILL.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-implement/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/core_template/README.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/migration-report.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for workspace/source import architecture
- source docs to audit: `docs/persona_memory_v10/product/PRD_v10.md`, `05-profile-build-workflow.md`, `02-persistence-postgres.md`, `09-testing-quality-gates.md`, and `11-technical-stack-and-preflight.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no archived architecture source was migrated

## Implement

- `.specify/feature.json`
- `package.json`
- `pnpm-lock.yaml`
- `apps/api/package.json`
- `apps/api/README.md`
- `apps/api/src/api.test.ts`
- `apps/api/src/app.ts`
- `apps/api/src/index.ts`
- `apps/api/src/routes/workspaces.ts`
- `apps/api/src/source-import-service.ts`
- `apps/api/src/zod-route.ts`
- `packages/contracts/package.json`
- `packages/contracts/README.md`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/source-role.ts`
- `packages/db/package.json`
- `packages/db/README.md`
- `packages/db/src/index.ts`
- `packages/db/src/source-import-repository.ts`
- `packages/db/src/source-import-repository.test.ts`
- `packages/persona-core/package.json`
- `packages/persona-core/README.md`
- `packages/persona-core/src/index.ts`
- `packages/persona-core/src/source-import.ts`
- `packages/persona-core/src/source-import.test.ts`
- `specs/008-workspace-source-import-canonicalization/spec.md`
- `specs/008-workspace-source-import-canonicalization/plan.md`
- `specs/008-workspace-source-import-canonicalization/data-model.md`
- `specs/008-workspace-source-import-canonicalization/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Environment key presence | pass: DB/Redis/provider/object-store keys present without printing secrets; `AUTH_SECRET` missing and auth remains deferred |
| Docker service health | pass: Postgres, Redis, and MinIO were up and healthy before implementation |
| Spec Kit subtask list | pass: `specs/008-workspace-source-import-canonicalization/tasks.md` with T001-T030 |
| Feishu source parsing | pass: reference Feishu `.txt` normalizes into ordered canonical messages and three source speakers |
| Canonical JSONL parsing | pass: valid JSONL imports; malformed rows return failed quality and API parse errors |
| Workspace API | pass: `POST /api/workspaces` creates durable Postgres workspace rows |
| Source import API | pass: `POST /api/workspaces/:workspaceId/sources` stores raw artifact bytes and persists source document, speakers, canonical messages, and import quality rows |
| Transaction boundary | pass: repository integration tests run source import in one Postgres transaction in an isolated schema |
| Trace readiness | pass: import quality reports, source spans, source message ids, storage URI, and canonical row order are persisted for later Trace Console |
| Provider availability | not required; this slice does not execute provider-backed behavior |
| Worker runtime | not used for source import in this slice; worker health was checked during preflight because later profile build is async |
| Module README current | pass for `apps/api`, `packages/contracts`, `packages/db`, and `packages/persona-core` |
| TypeScript file leading comments | pass for added/edited TypeScript files |
| Free custom text input | not applicable; no web UI was added or changed in this slice |

## Commands Run

```bash
sed -n '1,220p' /Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md
node -v
pnpm -v
docker compose ps
pnpm install --frozen-lockfile
pnpm db:migrate && pnpm db:check
pnpm object-store:check && pnpm worker:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
.specify/scripts/bash/setup-tasks.sh --json
pnpm install
pnpm contracts:check
pnpm persona-core:check
pnpm db:check
pnpm api:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps/api/src packages/contracts/src packages/db/src packages/persona-core/src -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" apps/api/src packages/contracts/src packages/db/src packages/persona-core/src -g '!*.test.ts'
rg -n "TEXT_BASE_URL|TEXT_ENDPOINT_ID|TEXT_API_KEY|/responses|fetch\(|provider" apps/api/src/source-import-service.ts apps/api/src/routes/workspaces.ts packages/persona-core/src/source-import.ts packages/db/src/source-import-repository.ts -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/008-workspace-source-import-canonicalization apps/api packages/contracts packages/db packages/persona-core docs/logs/task_summary/008-workspace-source-import-canonicalization.md
```

## Test Results

- `pnpm install --frozen-lockfile`: pass.
- `pnpm db:migrate && pnpm db:check`: pass during preflight.
- `pnpm object-store:check && pnpm worker:check`: pass during preflight.
- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm persona-core:check`: pass, 1 test file and 3 tests.
- `pnpm db:check`: pass, 2 test files and 5 tests.
- `pnpm api:check`: pass, 1 test file and 8 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 7 test files and 32 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider-backed behavior scan: no source import implementation calls provider endpoints.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 8 boundary.

## Unresolved Blockers / Follow-Up

1. Task 9 must add source-level speaker binding and workspace roles before profile build can bind target/context/other roles.
2. Task 10 must add the async profile build workflow skeleton; Task 8 keeps source import synchronous and does not enqueue profile build jobs.
3. Auth/session guards remain deferred because `AUTH_SECRET` is not configured in local env and no auth route contract exists yet.
4. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 8.
