---
type: feat
scope: personaBuild
layers: [api,db,worker]
status: completed
date: 2026-06-30
---

# Task 10: Profile Build Workflow Skeleton

Status: completed
Checked At: 2026-06-30 13:19:55 CST
Scope: PersonaMemory v10 profile build run start, durable queue outbox intent, and idempotent worker-start skeleton

## Task

Profile Build workflow skeleton and queue handoff.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/architecture/05-profile-build-workflow.md` sections for inputs, statuses, step sequence, idempotency key, trace requirements, and Task 10 non-provider boundary.
- `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md` sections for BullMQ transport, `queue_outbox` truth, `worker_runs`, queue name, job name, payload, and idempotency key.
- `docs/reference/README.md`.
- `docs/reference/input_example/feishu_input.txt`.
- `specs/010-profile-build-workflow-skeleton/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-tasks/SKILL.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-implement/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/core_template/README.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/migration-report.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for profile build workflow skeleton and queue handoff architecture
- source docs to audit: `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`, `05-profile-build-workflow.md`, `09-testing-quality-gates.md`, and `11-technical-stack-and-preflight.md`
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
- `apps/api/src/profile-build-service.ts`
- `apps/api/src/routes/profile-builds.ts`
- `apps/worker/README.md`
- `apps/worker/package.json`
- `apps/worker/src/index.ts`
- `apps/worker/src/profile-build-handler.ts`
- `apps/worker/src/queue-runtime.test.ts`
- `packages/contracts/README.md`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/profile-build.ts`
- `packages/db/README.md`
- `packages/db/package.json`
- `packages/db/src/index.ts`
- `packages/db/src/profile-build-repository.ts`
- `packages/db/src/profile-build-repository.test.ts`
- `pnpm-lock.yaml`
- `specs/010-profile-build-workflow-skeleton/spec.md`
- `specs/010-profile-build-workflow-skeleton/plan.md`
- `specs/010-profile-build-workflow-skeleton/data-model.md`
- `specs/010-profile-build-workflow-skeleton/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Environment key presence | pass: provider keys were inspected during current goal preflight without printing secrets; no provider endpoint is used in Task 10 |
| Spec Kit subtask list | pass: `specs/010-profile-build-workflow-skeleton/tasks.md` with T001-T026 |
| Start profile build API | pass: `POST /api/workspaces/:workspaceId/profile-builds` validates source readiness, confirmed bindings, and role class before creating a queued run |
| Durable queue intent | pass: `ProfileBuildRepository.startProfileBuild` writes run, initial steps, and pending `profile-build` outbox row in one transaction |
| Worker start skeleton | pass: `handleProfileBuildTask` accepts `start_profile_build`, marks the run running, and records deterministic skeleton steps/tool calls |
| Idempotency | pass: repository and worker tests verify repeated worker-start handling does not duplicate skeleton rows |
| Profile memory boundary | pass: no provider call, PersonaDocument, PersonaVersionCommit, PersonaHead, profile extraction, profile merge, or final document save behavior is introduced |
| Module README current | pass for `apps/api`, `apps/worker`, `packages/contracts`, and `packages/db` |
| TypeScript file leading comments | pass for added/edited TypeScript files |
| Free custom text input | not applicable; no web UI was added or changed in this slice |

## Commands Run

```bash
.specify/scripts/bash/setup-tasks.sh --json
pnpm typecheck
pnpm contracts:check
pnpm db:check
pnpm worker:check
pnpm api:check
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps/api/src apps/worker/src packages/contracts/src packages/db/src -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" apps/api/src apps/worker/src packages/contracts/src packages/db/src -g '!*.test.ts'
rg -n "TEXT_BASE_URL|TEXT_ENDPOINT_ID|TEXT_API_KEY|/responses|fetch\\(|provider" apps/api/src/profile-build-service.ts apps/api/src/routes/profile-builds.ts apps/worker/src/profile-build-handler.ts packages/db/src/profile-build-repository.ts packages/contracts/src/profile-build.ts -i
rg -n "persona_version_commits|persona_documents|persona_heads|PersonaVersionCommit|PersonaDocument|PersonaHead|provider_traces|evidence_refs|observation_records" apps/api/src/profile-build-service.ts apps/api/src/routes/profile-builds.ts apps/worker/src/profile-build-handler.ts packages/db/src/profile-build-repository.ts -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/010-profile-build-workflow-skeleton apps/api apps/worker packages/contracts packages/db -g '!docs/logs/task_summary/010-profile-build-workflow-skeleton.md'
```

## Test Results

- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm db:check`: pass, 4 test files and 10 tests.
- `pnpm worker:check`: pass, 1 test file and 6 tests.
- `pnpm api:check`: pass, 1 test file and 12 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 9 test files and 42 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider-backed behavior scan: no profile build Task 10 implementation calls provider endpoints.
- Persona memory write-boundary scan: no PersonaDocument, PersonaVersionCommit, PersonaHead, provider trace, evidence ref, or observation record writes are introduced.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 10 boundary.

## Unresolved Blockers / Follow-Up

1. Task 11 must add the extraction/provider-backed portion that consumes the queued/running profile build run.
2. Task 10 intentionally does not write profile memory documents, persona commits, profile heads, or provider traces.
3. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 10.
