---
type: feat
scope: worker
layers: [worker,db]
status: completed
date: 2026-06-30
---

# Task 5: Redis/BullMQ Outbox Foundation

Status: completed
Checked At: 2026-06-30 11:45:38 CST
Scope: PersonaMemory v10 Redis/BullMQ worker runtime foundation

## Task

Redis/BullMQ/outbox foundation.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, and validation policy.
- `/Users/carrick/.codex/attachments/bc18b9b2-6006-4de8-806f-605b47d9fc0d/goal-objective.md`.
- `docs/persona_memory_v10/product/PRD_v10.md` sections 2.1-2.4, 5.1-5.2, and 10.G-10.H.
- `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md` sections 1-13.
- `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md` sections 5.1, 5.4, and 5.5 Redis/BullMQ row.
- `packages/db/migrations/0000_persona_memory_v10.sql` queue outbox and worker run tables.
- `packages/db/src/schema.ts` queue outbox and worker run Drizzle definitions.
- `specs/005-redis-bullmq-outbox/spec.md`, `plan.md`, `data-model.md`, and generated `tasks.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-tasks/SKILL.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-implement/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/core_template/README.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/migration-report.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for Redis/BullMQ worker architecture
- source docs to audit: `docs/persona_memory_v10/product/PRD_v10.md`, `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`, `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`, and DB schema/migration files
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no legacy architecture source was migrated

## Implement

- `.specify/feature.json`
- `package.json`
- `pnpm-lock.yaml`
- `apps/worker/package.json`
- `apps/worker/README.md`
- `apps/worker/src/bullmq-task-client.ts`
- `apps/worker/src/errors.ts`
- `apps/worker/src/index.ts`
- `apps/worker/src/outbox-publisher.ts`
- `apps/worker/src/outbox-repository.ts`
- `apps/worker/src/queue-registry.ts`
- `apps/worker/src/queue-runtime.test.ts`
- `apps/worker/src/readiness.ts`
- `apps/worker/src/redis-config.ts`
- `apps/worker/src/worker-run-repository.ts`
- `apps/worker/src/worker-runtime.ts`
- `packages/contracts/package.json`
- `packages/contracts/README.md`
- `packages/contracts/src/index.ts`
- `packages/contracts/src/queue.ts`
- `specs/005-redis-bullmq-outbox/spec.md`
- `specs/005-redis-bullmq-outbox/plan.md`
- `specs/005-redis-bullmq-outbox/data-model.md`
- `specs/005-redis-bullmq-outbox/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Docker service health | pass: Postgres, Redis, and MinIO containers healthy |
| Redis ping | pass: `PONG` |
| Environment key presence | pass: `REDIS_URL`, `DATABASE_URL`, `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` present without printing secrets |
| Spec Kit subtask list | pass: `specs/005-redis-bullmq-outbox/tasks.md` with T001-T024 |
| Queue payload contracts | pass: Zod queue task schemas parse valid payloads and reject invalid payloads |
| Deterministic enqueue | pass: duplicate typed task enqueue returns the same BullMQ job id and one Redis job |
| Outbox replay | pass: pending row moves to `sent`; replay does not duplicate the Redis job |
| Worker run idempotency | pass: duplicate job attempt skips the handler and preserves one `worker_runs` row |
| Readiness | pass: Redis ping plus queue depth for registered queues |
| Module README current | pass for `apps/worker` and `packages/contracts` |
| TypeScript file leading comments | pass |
| Provider availability | not required; this slice does not execute provider-backed behavior |
| MUI MCP | not required; this slice has no MUI UI surface |

## Commands Run

```bash
git rev-parse --show-toplevel
.specify/scripts/bash/setup-tasks.sh --json
docker compose ps
docker compose exec -T redis redis-cli ping
pnpm install --frozen-lockfile
pnpm add --filter @persona-memory/worker bullmq ioredis pino pg '@persona-memory/contracts@workspace:*'
pnpm add --filter @persona-memory/worker ioredis@5.10.1
pnpm worker:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "in-memory queue|memory queue|in-memory.*BullMQ|Redis.*product truth|product truth.*Redis|Redis-as-product|accepted memory.*Redis|active head.*Redis" apps packages -g '*.ts' -g '*.tsx' -g '*.md' -i
rg -n "new Queue\(|new Worker\(|new QueueEvents\(|from ['\"]bullmq['\"]" apps packages -g '*.ts'
rg -n "queue_outbox|worker_runs|persona-memory:.*:cache|from ['\"]bullmq['\"]|new Queue\(|new Worker\(" apps packages -g '*.ts' -g '*.md'
rg -n "in-memory|memory-backed|fake|mock|dummy" apps/worker packages/contracts/src/queue.ts -g '*.ts' -i
```

## Test Results

- `pnpm install --frozen-lockfile`: pass.
- `pnpm worker:check`: pass, 1 test file and 5 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 4 test files and 19 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in implementation files.
- In-memory queue/fake/mock scan: no matches in Task 5 implementation files.
- Redis-as-product-truth scan: matches only code comments and README wording that explicitly say Redis is not product truth.
- Direct BullMQ construction scan: matches only `apps/worker/src/bullmq-task-client.ts` and `apps/worker/src/worker-runtime.ts`, the intended worker runtime boundary files.
- `queue_outbox` / `worker_runs` scan: matches DB schema/migration, worker repositories, and README boundary descriptions.

## Unresolved Blockers / Follow-Up

1. Task 6 must add the Fastify Product API foundation before API commands can create outbox rows from real routes.
2. Task 8 and Task 10 must add domain-specific import/profile-build handlers that use this worker runtime foundation.
3. Provider-backed extraction remains unimplemented and will require provider health checks in later slices.
4. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 5.
