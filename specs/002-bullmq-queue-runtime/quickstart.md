# Quickstart: BullMQ Queue Runtime

This guide validates the BullMQ queue-runtime slice. It is a planning artifact,
not an implementation script.

## Prerequisites

- Current feature context: `specs/002-bullmq-queue-runtime/`
- DB Import Foundation committed or explicitly verified.
- Docker / Docker Compose available.
- Local `.env.local` with `DATABASE_URL` and `REDIS_URL`.
- Provider variables are required only if provider-backed job code is touched.

## 1. Start Local Runtime Dependencies

```bash
docker compose up -d postgres redis
docker compose ps postgres redis
```

Expected outcome:

- `person-agent-postgres-1` maps host `5433` to container `5432`.
- `person-agent-redis-1` maps host `6380` to container `6379`.

## 2. Implementation Preflight

Before code edits:

```bash
git status --short --branch
node -v
pnpm -v
docker compose ps postgres redis
```

Then verify:

- `.env` / `.env.local` does not require an unavailable DB or Redis target.
- Postgres ping succeeds.
- Redis ping succeeds.
- Provider health is checked only if provider-backed job code will be touched.

If Redis is unavailable, stop implementation and report a dependency blocker.
Do not use an in-memory queue fallback.

## 3. TDD Order

Write failing tests before implementation in this order:

1. Queue name and payload schema contract tests.
2. Deterministic job id tests.
3. API task client real BullMQ enqueue test.
4. Outbox publisher pending-to-sent integration test.
5. Worker real BullMQ consume and DB side-effect integration test.
6. Duplicate import-normalization idempotency test.
7. Retry classification test for retryable dependency error and final
   validation error.
8. Worker readiness and graceful shutdown test.
9. `/ready` redaction test if the HTTP route is added in this slice.

## 4. Targeted Validation Commands

Preferred direct script-body commands when local pnpm build approval blocks
script execution:

```bash
./node_modules/.bin/tsc -b
./node_modules/.bin/eslint .
./node_modules/.bin/vitest run tests/contract tests/unit tests/integration --passWithNoTests
```

Required project commands to attempt before completion:

```bash
pnpm typecheck
pnpm test
pnpm lint
```

If `pnpm` is blocked by `ERR_PNPM_IGNORED_BUILDS`, report that separately and
include direct script-body results.

## 5. Queue Runtime Proof

The implementation is not complete until a test proves:

```text
queue_outbox pending row
-> outbox publisher
-> BullMQ job with deterministic jobId
-> Worker consumes real Redis job
-> repositories write durable import-normalization side effects
-> duplicate delivery does not duplicate rows
```

The test may use isolated test workspace ids and cleanup rows, but must use real
Redis/BullMQ or an explicitly isolated equivalent. It must not use final-chain
in-memory queue substitution.

## 6. Readiness And Shutdown Proof

Validate:

- Redis readiness reports true with no secrets when Redis is reachable.
- Redis readiness reports dependency unavailable with no secrets when Redis is
  unreachable.
- Worker shutdown closes workers, QueueEvents, queues, Redis connections, and
  DB pool in order.

## 7. README Freshness

Any code edit under these modules requires README verification in the same
change:

- `apps/api/README.md`
- `apps/worker/README.md`
- `packages/contracts/README.md`
- `packages/db/README.md`

Additional READMEs must be updated if implementation expands into other
`apps/*` or `packages/*` modules.

## 8. Completion Gate

Before reporting completion:

```bash
git status --short --branch
git diff --check
pnpm typecheck
pnpm test
pnpm lint
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

Also run targeted queue-runtime tests and report:

- queue names and payload schemas added or changed;
- job id formats;
- tests added first;
- files changed;
- README files updated;
- any dependency blockers.

## 9. Completion Record - 2026-06-27

Preflight results:

- Docker services were already running from this repository compose file:
  Postgres on host `5433` and Redis on host `6380`.
- Postgres readiness passed through the project DB client.
- Redis readiness passed with PONG against `REDIS_URL`.
- Provider health was not required for this slice because no provider-backed job
  implementation was changed.

Queue runtime proof added:

- `queue_outbox` pending rows can be claimed, published to BullMQ, and marked
  sent.
- `import-normalization` jobs are consumed from real Redis/BullMQ and write
  durable SourceDocument timeline and import-quality rows through Postgres
  repositories.
- Duplicate import-normalization deliveries do not duplicate durable timeline
  rows.
- Retryable dependency errors retry; invalid payloads fail final.
- `/ready` exposes redacted Redis/queue readiness with no secrets.
- Worker shutdown closes workers, QueueEvents, queues, Redis, and DB resources
  in order.

Validation results:

- `git diff --check`: passed.
- `./node_modules/.bin/tsc -b --pretty false`: passed.
- `./node_modules/.bin/eslint .`: passed.
- `./node_modules/.bin/vitest run --passWithNoTests`: passed, 66 files and 103
  tests.
- Targeted queue-runtime Vitest command: passed, 20 files and 28 tests.
- `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i`:
  no matches.
- `pnpm typecheck`, `pnpm test`, and `pnpm lint` were attempted and blocked by
  `ERR_PNPM_IGNORED_BUILDS` before script execution. Direct script-body
  equivalents above passed.

README inventories updated:

- `apps/api/README.md`
- `apps/worker/README.md`
- `packages/contracts/README.md`
- `packages/db/README.md`

Remaining queue-runtime blockers:

- No implementation blocker remains for 002. The only command-level blocker is
  pnpm build-script approval in the local package manager wrapper.
