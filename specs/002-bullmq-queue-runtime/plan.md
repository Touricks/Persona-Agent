# Implementation Plan: BullMQ Queue Runtime

**Branch**: `002-bullmq-queue-runtime` | **Date**: 2026-06-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-bullmq-queue-runtime/spec.md`

## Summary

Implement the queue-runtime slice after DB Import Foundation: move background
continuation from DTO-only job functions and direct dispatch into real
Redis/BullMQ runtime behavior. The slice proves durable `queue_outbox` handoff,
typed task-client enqueue, BullMQ consume, retry classification, idempotent
import-normalization side effects, queue readiness, and graceful shutdown.

This plan intentionally does not generate OpenAPI and does not implement
provider extraction. It treats `docs/core/contracts/contract_mapping_v1.md` as
the behavior-level API source of truth and
`docs/self-use/stage2_docs/queue_runtime_v1.md` as the queue execution design.

## Technical Context

**Language/Version**: TypeScript 5.9. Current local package manifest declares
Node.js `>=24.14.0`; docs/core still names Node.js `>=25` as the original
runtime target. Queue runtime code must stay compatible with `>=24.14.0` unless
docs/core is amended to reinstate a stricter target.

**Primary Dependencies**: pnpm 10.14.0 target, Hono 4, Zod 4, Drizzle ORM,
PostgreSQL, Redis, BullMQ, Pino, Vitest, Playwright. Provider dependencies are
not used unless provider-backed queue handlers are touched.

**Storage**: PostgreSQL remains product truth. Redis/BullMQ is runtime
infrastructure. `queue_outbox` is the durable handoff table and BullMQ stores
ephemeral queue execution state.

**Testing**: Vitest for contract/unit/integration tests with real local Redis
and Postgres for final queue proof. Playwright is not required for this slice
unless `/ready` is surfaced through browser audit UI.

**Target Platform**: Local TypeScript monorepo services. API expected on
`127.0.0.1:8787`, Postgres on host `5433`, Redis on host `6380`.

**Project Type**: Full-stack web application plus worker runtime and shared
packages.

**Performance Goals**: Correctness first. Local defaults follow
`queue_runtime_v1.md`: import normalization concurrency 2, timeout 60s,
attempts 3, exponential backoff. Queue metrics record attempts, duration, queue
depth, retryability, and outbox status.

**Constraints**:

- No in-memory queue fallback in final runtime chain.
- No fake task client or direct function call as final enqueue/consume proof.
- No full OpenAPI in this slice.
- No provider health requirement unless provider-backed job code is touched.
- Handler side effects must be idempotent because BullMQ is at-least-once.
- No TODO/FIXME/stub/placeholder/mock/fake/dummy tokens in implementation files.

**Scale/Scope**: Complete the queue runtime foundation and one real queue-backed
business path: `queue_outbox` -> BullMQ `import-normalization` -> worker
handler -> durable canonical timeline/import quality side effects. Other queues
receive contract and registry coverage but can defer domain-specific handlers to
later slices.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- PASS - Docs/PRD source authority and reference routing: this plan depends on
  `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, `docs/core/*`, and
  `docs/self-use/stage2_docs/queue_runtime_v1.md`. Provider references under
  `docs/reference/` are only required if provider-backed job code is touched.
- PASS - Evidence-first behavior: queue runtime transports commands and writes
  deterministic persisted side effects; it does not turn provider candidates
  into memory.
- PASS - Speaker-neutral normalization: import-normalization preserves canonical
  source speaker labels and does not bind people.
- PASS - External model availability gate: provider-backed work is out of scope
  for the first queue proof. If touched, implementation must check configured
  provider availability before edits continue.
- PASS - Contract-first delivery: queue names, payload schemas, job id helpers,
  retry classes, and outbox contracts are planned before API/worker runtime
  consumes them.
- N/A - MUI-first frontend delivery: no frontend form surface is changed in this
  queue runtime plan. `/ready` may be API-only.
- PASS - Module README inventory discipline: affected `apps/api`,
  `apps/worker`, `packages/contracts`, and `packages/db` READMEs must be
  updated during implementation.
- PASS - Testable demo quality gates: this plan defines contract, unit,
  integration, readiness, shutdown, idempotency, and retry tests.

## Project Structure

### Documentation (this feature)

```text
specs/002-bullmq-queue-runtime/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── queue-runtime-contracts.md
    ├── outbox-contracts.md
    └── readiness-contracts.md
```

### Source Code (repository root)

```text
apps/
├── api/
│   ├── src/tasks/
│   ├── src/routes/
│   └── README.md
└── worker/
    ├── src/runtime/
    ├── src/jobs/
    ├── src/observability/
    └── README.md

packages/
├── contracts/
│   ├── src/v8/jobs.ts
│   ├── src/shared/statuses.ts
│   └── README.md
└── db/
    ├── src/repositories/
    ├── src/schema/queue.ts
    └── README.md

tests/
├── contract/
├── integration/
└── unit/
```

**Structure Decision**: Keep queue runtime owned by `apps/worker/src/runtime`
and expose API enqueue through `apps/api/src/tasks`. Shared queue contracts stay
in `packages/contracts`; durable handoff and outbox status live in
`packages/db`. Domain handler policy remains in existing job modules and
`packages/persona-core`.

## Phase 0: Research Decisions

Phase 0 output is [research.md](./research.md). It resolves:

- BullMQ/Redis vs Postgres-only queue.
- Transactional outbox as the durable API-to-worker handoff.
- Task client boundary.
- Retry classification policy.
- Connection lifecycle and shutdown order.
- Node compatibility decision for this slice.

## Phase 1: Design And Contracts

Phase 1 outputs:

- [data-model.md](./data-model.md)
- [contracts/queue-runtime-contracts.md](./contracts/queue-runtime-contracts.md)
- [contracts/outbox-contracts.md](./contracts/outbox-contracts.md)
- [contracts/readiness-contracts.md](./contracts/readiness-contracts.md)
- [quickstart.md](./quickstart.md)

## Queue Runtime Implementation Slices

| Slice | Scope | Primary Tests | Notes |
| --- | --- | --- | --- |
| QR0 | Preflight and current-state verification | DB ping, Redis ping, provider skipped unless touched | Must run before implementation |
| QR1 | Contract expansion | Queue names, payload schemas, job id helper tests | Add `persona-answer` and `outbox-publish` if absent |
| QR2 | Redis/BullMQ runtime foundation | Queue registry, QueueEvents, readiness, shutdown tests | Runtime code owns BullMQ classes |
| QR3 | API typed task client | Real BullMQ enqueue test with expected jobId | API services do not import BullMQ |
| QR4 | Queue outbox repository and publisher | Pending row published and marked sent | Must handle publish race/idempotency |
| QR5 | Import-normalization real worker path | Worker consumes real job and writes DB side effects | Uses repository read/write, not direct function dispatch |
| QR6 | Retry classification | Retryable error retries; validation error fails final | Includes error-code mapping |
| QR7 | README and validation gate | README inventories, pnpm/direct validations, scan | Completion report only after gates |

## Queue Registry Defaults

| Queue | Required in this slice | Handler completion |
| --- | --- | --- |
| `import-normalization` | yes | real BullMQ consume writes durable side effects |
| `outbox-publish` | yes | publisher service can be scheduled or invoked in tests |
| `evidence-window-build` | registry only | existing handler remains non-runtime proof |
| `window-extraction-orchestration` | registry only | provider-backed handler later |
| `observation-validation` | registry only | later evidence validation slice |
| `person-evidence-indexing` | registry only | later evidence indexing slice |
| `cross-window-aggregation` | registry only | later aggregation slice |
| `persona-snapshot-build` | registry only | later commit runtime slice |
| `persona-document-build` | registry only | later read-model slice |
| `persona-answer` | contract/registry only | later answer runtime slice |
| `evaluation` | registry only | later release-hardening slice |

## Complexity Tracking

No constitution violations are required.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | N/A | N/A |

## Post-Design Constitution Check

- PASS - All design artifacts preserve PRD/docs/core source authority and do
  not recreate root `PRD.md`.
- PASS - Contracts identify queue names, payload boundaries, deterministic job
  ids, outbox state transitions, readiness, and shutdown.
- PASS - Provider availability remains a conditional implementation gate only
  when provider-backed handler code is touched.
- PASS - README freshness and no-mock/no-TODO validation are explicit
  completion gates.
