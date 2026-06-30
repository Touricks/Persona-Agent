# Implementation Plan: Redis/BullMQ Outbox Foundation

**Branch**: `005-redis-bullmq-outbox` | **Date**: 2026-06-30 | **Spec**: `specs/005-redis-bullmq-outbox/spec.md`

**Input**: Feature specification from `specs/005-redis-bullmq-outbox/spec.md`

## Summary

Implement Task 5 by adding queue payload contracts, a typed BullMQ task client, deterministic job id helpers, Redis readiness metrics, Postgres-backed outbox replay, worker run attempt logging, integration tests, scripts, and module README updates.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: BullMQ, IORedis, PostgreSQL client, Pino, Zod contracts

**Storage**: Redis for BullMQ runtime state; PostgreSQL for `queue_outbox` and `worker_runs`

**Testing**: Vitest integration tests using repository-owned Redis and isolated Postgres schemas

**Target Platform**: Node.js worker package consumed by future API/worker slices

**Project Type**: pnpm workspace app plus contracts package update

**Performance Goals**: Deterministic job ids prevent duplicate Redis jobs; outbox publisher claims bounded batches

**Constraints**: Redis is not product truth; no in-memory queue fallback; handlers must parse payloads and record worker attempts

**Scale/Scope**: P0 queue registry from architecture section 4 plus outbox publish queue

## Constitution Check

- Source of truth: Task 5 uses `docs/persona_memory_v10/product/PRD_v10.md` and `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`.
- Provider gate: Not applicable because no provider-backed behavior is executed.
- Runtime dependency gate: Redis must be healthy before queue tests; Postgres must be healthy before outbox/worker run tests.
- Module README discipline: `apps/worker/README.md` and `packages/contracts/README.md` must be updated with changed files, logic, dependencies, and consumers.
- Source comments: every TypeScript source file added under `apps/worker` and `packages/contracts` must start with a comment; any function must have a leading comment.
- No mock final-chain gate: tests use real Redis and Postgres boundaries, not an in-memory queue or fake repository.

## Project Structure

### Documentation (this feature)

```text
specs/005-redis-bullmq-outbox/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
packages/contracts/src/
├── queue.ts
└── index.ts

apps/worker/src/
├── bullmq-task-client.ts
├── errors.ts
├── index.ts
├── outbox-publisher.ts
├── outbox-repository.ts
├── queue-registry.ts
├── queue-runtime.test.ts
├── readiness.ts
├── redis-config.ts
└── worker-run-repository.ts
```

**Structure Decision**: Keep BullMQ construction in the worker runtime boundary and expose typed client/publisher helpers. Keep queue payload schemas in `packages/contracts` so future API and worker code parse the same contract.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| N/A | N/A | N/A |
