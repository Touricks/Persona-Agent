# Tasks: BullMQ Queue Runtime

**Input**: Design documents from `/specs/002-bullmq-queue-runtime/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: TDD is required by the feature request and spec. Write the listed tests first, confirm they fail for the intended missing behavior, then implement.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested independently after the shared foundation is complete.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel after dependencies in the same phase are satisfied
- **[Story]**: User story label from [spec.md](./spec.md)
- Every task includes an exact repository path

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Verify local runtime prerequisites and current implementation boundaries before queue code changes.

- [X] T001 Run preflight status and dependency checks from `specs/002-bullmq-queue-runtime/quickstart.md`
- [X] T002 Inspect active `.env` and `.env.local` for `DATABASE_URL` and `REDIS_URL` without printing secrets in `.env`
- [X] T003 Verify this repository's Docker services are running with Postgres on host `5433` and Redis on host `6380` using `docker compose ps`
- [X] T004 Run a Postgres readiness probe through existing DB client helpers in `packages/db/src/client.ts`
- [X] T005 Run a Redis readiness probe against `REDIS_URL` for queue runtime setup without adding in-memory fallback code in `apps/worker/src/env.ts`
- [X] T006 [P] Review queue implementation authority in `docs/core/architecture/runtime_flow_v1.md`, `docs/core/architecture/backend_v1.md`, and `docs/self-use/stage2_docs/queue_runtime_v1.md`
- [X] T007 [P] Review behavior-level API authority in `docs/core/contracts/contract_mapping_v1.md` before editing API task boundaries
- [X] T008 [P] Confirm provider health is not required because provider-backed job handlers are not implemented in this slice in `specs/002-bullmq-queue-runtime/quickstart.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared queue contracts, runtime scaffolding, outbox persistence boundaries, and validation helpers that block all user stories.

**Critical**: No user story work should begin until this phase is complete.

- [X] T009 [P] Add failing queue-name and payload-schema contract tests for all registry queues in `tests/contract/queue-runtime.contract.test.ts`
- [X] T010 [P] Add failing deterministic job id tests for import, outbox, evidence, provider, persona, answer, and evaluation jobs in `tests/unit/queue-job-ids.test.ts`
- [X] T011 [P] Add failing retry classification tests for validation, persistence, provider, and dependency errors in `tests/unit/queue-retry-classification.test.ts`
- [X] T012 [P] Add failing runtime redaction tests for Redis and queue readiness reports in `tests/unit/queue-readiness-redaction.test.ts`
- [X] T013 Define canonical queue names, strict payload schemas, queue metadata, and job id helpers in `packages/contracts/src/v8/jobs.ts`
- [X] T014 Export queue contracts and retry classification types from `packages/contracts/src/index.ts`
- [X] T015 Add queue recoverability and final failure statuses needed by runtime classification in `packages/contracts/src/shared/statuses.ts`
- [X] T016 Add queue runtime error codes to shared error contracts in `packages/contracts/src/shared/errors.ts`
- [X] T017 Create Redis connection configuration and redacted dependency status helpers in `apps/worker/src/runtime/redis.ts`
- [X] T018 Create BullMQ queue registry and default job options in `apps/worker/src/runtime/queue-registry.ts`
- [X] T019 Create worker registry and handler registration boundary in `apps/worker/src/runtime/worker-registry.ts`
- [X] T020 Create QueueEvents lifecycle manager in `apps/worker/src/runtime/queue-events.ts`
- [X] T021 Create queue retry classifier in `apps/worker/src/runtime/retry-classification.ts`
- [X] T022 Create queue readiness reporter in `apps/worker/src/runtime/readiness.ts`
- [X] T023 Create graceful shutdown coordinator in `apps/worker/src/runtime/shutdown.ts`
- [X] T024 Add queue outbox repository interface and row mapper in `packages/db/src/repositories/queue-outbox-repository.ts`
- [X] T025 Export queue outbox repository types from `packages/db/src/repositories/index.ts`
- [X] T026 Verify `queue_outbox` schema supports status, attempts, error, and published timestamp fields in `packages/db/src/schema/queue.ts`
- [X] T027 Update module inventory for shared queue foundations in `packages/contracts/README.md`
- [X] T028 Update module inventory for DB queue foundations in `packages/db/README.md`
- [X] T029 Update module inventory for worker runtime foundations in `apps/worker/README.md`

**Checkpoint**: Queue contracts, runtime composition points, outbox repository boundary, retry classification, readiness, and shutdown scaffolding are ready for user-story implementation.

---

## Phase 3: User Story 1 - Queue Source Import Continuation (Priority: P1) MVP

**Goal**: Source import creates a durable outbox request, outbox publisher enqueues a real BullMQ import-normalization job, and the worker writes durable timeline/quality side effects.

**Independent Test**: Import or seed a SourceDocument and pending `queue_outbox` row, publish it to Redis/BullMQ, run the worker, and verify canonical timeline and import quality rows are written once.

### Tests for User Story 1

- [X] T030 [P] [US1] Add failing outbox pending-to-sent integration test using real Postgres and BullMQ in `tests/integration/queue-outbox-publisher.test.ts`
- [X] T031 [P] [US1] Add failing worker consume integration test for `import-normalization` durable DB side effects in `tests/integration/import-normalization-queue.test.ts`
- [X] T032 [P] [US1] Add failing duplicate delivery idempotency test for import normalization in `tests/integration/import-normalization-idempotency.test.ts`
- [X] T033 [P] [US1] Add failing repository unit tests for queue outbox state transitions in `tests/unit/queue-outbox-repository.test.ts`

### Implementation for User Story 1

- [X] T034 [US1] Implement Postgres queue outbox repository methods in `packages/db/src/repositories/postgres-queue-outbox-repository.ts`
- [X] T035 [US1] Export Postgres queue outbox repository factory from `packages/db/src/repositories/index.ts`
- [X] T036 [US1] Add queue outbox migration coverage for missing publish/error fields in `packages/db/src/migrations.ts`
- [X] T037 [US1] Implement outbox publisher service with claim, payload parse, BullMQ enqueue, sent, retryable, and final transitions in `apps/worker/src/runtime/outbox-publisher.ts`
- [X] T038 [US1] Implement import-normalization handler adapter that loads SourceDocument and writes through repositories in `apps/worker/src/jobs/import-normalization.ts`
- [X] T039 [US1] Wire import-normalization queue registration into worker runtime in `apps/worker/src/worker.ts`
- [X] T040 [US1] Ensure source import writes deterministic outbox payload and job id in `apps/api/src/routes/sources.ts`
- [X] T041 [US1] Add DB cleanup helpers for queue integration tests in `tests/helpers/queue-runtime.ts`
- [X] T042 [US1] Update DB module inventory for queue outbox repository changes in `packages/db/README.md`
- [X] T043 [US1] Update worker module inventory for outbox publisher and import-normalization runtime in `apps/worker/README.md`
- [X] T044 [US1] Update API module inventory for source import queue handoff changes in `apps/api/README.md`

**Checkpoint**: US1 proves `queue_outbox -> BullMQ -> import-normalization worker -> durable DB side effects` without direct function dispatch.

---

## Phase 4: User Story 2 - Typed Queue Runtime Boundary (Priority: P1)

**Goal**: API and business services enqueue through a typed task client and shared queue registry rather than importing BullMQ classes directly.

**Independent Test**: Valid payloads enqueue through the task client with the expected job id; invalid payloads fail before side effects; application code outside runtime files does not instantiate BullMQ classes.

### Tests for User Story 2

- [X] T045 [P] [US2] Add failing API task client BullMQ enqueue test with expected job id in `tests/integration/api-task-client.test.ts`
- [X] T046 [P] [US2] Add failing invalid producer payload final-failure test in `tests/unit/api-task-client-validation.test.ts`
- [X] T047 [P] [US2] Add failing source scan test that blocks BullMQ class imports outside runtime files in `tests/unit/queue-boundary-imports.test.ts`
- [X] T048 [P] [US2] Add failing consumer payload parse test for worker wrapper in `tests/unit/queue-worker-payload-boundary.test.ts`

### Implementation for User Story 2

- [X] T049 [US2] Create typed API task client interface and enqueue result types in `apps/api/src/tasks/task-client.ts`
- [X] T050 [US2] Implement BullMQ-backed API task client using queue registry contracts in `apps/api/src/tasks/bullmq-task-client.ts`
- [X] T051 [US2] Add API task client factory with Redis dependency-unavailable mapping in `apps/api/src/tasks/index.ts`
- [X] T052 [US2] Replace direct queue or worker dispatch in source import continuation with typed task client or durable outbox boundary in `apps/api/src/routes/sources.ts`
- [X] T053 [US2] Implement worker payload parser wrapper that validates every job before handler execution in `apps/worker/src/runtime/job-wrapper.ts`
- [X] T054 [US2] Update queue registry exports to expose typed producer helpers without leaking BullMQ classes in `apps/worker/src/runtime/queue-registry.ts`
- [X] T055 [US2] Update contracts module inventory for queue payload and job id helpers in `packages/contracts/README.md`
- [X] T056 [US2] Update API module inventory for task client files and consumers in `apps/api/README.md`
- [X] T057 [US2] Update worker module inventory for worker wrapper and registry changes in `apps/worker/README.md`

**Checkpoint**: US2 proves API/business enqueue boundaries are typed and BullMQ usage is isolated to queue runtime code.

---

## Phase 5: User Story 3 - Retry And Failure Classification (Priority: P2)

**Goal**: Retryable dependency/persistence/provider errors and final validation errors are classified consistently and surfaced through BullMQ runtime behavior.

**Independent Test**: Forced retryable errors trigger BullMQ attempts/backoff; forced final validation errors fail final without partial side effects; provider health gate is enforced only if provider-backed code is touched.

### Tests for User Story 3

- [X] T058 [P] [US3] Add failing BullMQ retry integration test for dependency-unavailable error in `tests/integration/queue-retry-behavior.test.ts`
- [X] T059 [P] [US3] Add failing final validation error integration test with no partial side effects in `tests/integration/queue-final-failure.test.ts`
- [X] T060 [P] [US3] Add failing outbox publish race and retry classification test in `tests/integration/queue-outbox-race.test.ts`
- [X] T061 [P] [US3] Add failing provider-backed-code guard test that requires provider health only when provider handlers are touched in `tests/unit/queue-provider-gate.test.ts`

### Implementation for User Story 3

- [X] T062 [US3] Implement typed queue runtime error classes in `apps/worker/src/runtime/errors.ts`
- [X] T063 [US3] Wire retry classification into worker job wrapper and BullMQ failure handling in `apps/worker/src/runtime/job-wrapper.ts`
- [X] T064 [US3] Wire retry classification into outbox publisher failure transitions in `apps/worker/src/runtime/outbox-publisher.ts`
- [X] T065 [US3] Add dependency-unavailable enqueue result mapping to API task client in `apps/api/src/tasks/bullmq-task-client.ts`
- [X] T066 [US3] Ensure import-normalization handler writes no partial duplicate side effects after final validation failure in `apps/worker/src/jobs/import-normalization.ts`
- [X] T067 [US3] Document provider health conditional gate for provider-backed queue handlers in `specs/002-bullmq-queue-runtime/quickstart.md`
- [X] T068 [US3] Update worker README for retry classification and provider gate behavior in `apps/worker/README.md`
- [X] T069 [US3] Update API README for dependency-unavailable task client behavior in `apps/api/README.md`

**Checkpoint**: US3 proves queue failures retry or fail final according to policy rather than default throw behavior.

---

## Phase 6: User Story 4 - Readiness And Graceful Shutdown (Priority: P2)

**Goal**: Queue readiness and worker shutdown are explicit, redacted, and close workers, QueueEvents, queues, Redis connections, and DB pool in order.

**Independent Test**: Start queue runtime against local Redis/Postgres, verify redacted readiness, simulate Redis unavailable, then shutdown and assert closure order.

### Tests for User Story 4

- [X] T070 [P] [US4] Add failing Redis reachable readiness integration test in `tests/integration/queue-readiness.test.ts`
- [X] T071 [P] [US4] Add failing Redis unavailable readiness test without secret leakage in `tests/integration/queue-readiness-unavailable.test.ts`
- [X] T072 [P] [US4] Add failing graceful shutdown order test in `tests/unit/queue-runtime-shutdown.test.ts`
- [X] T073 [P] [US4] Add failing API `/ready` queue status redaction test in `tests/contract/ready-route.contract.test.ts`

### Implementation for User Story 4

- [X] T074 [US4] Implement queue runtime readiness aggregation in `apps/worker/src/runtime/readiness.ts`
- [X] T075 [US4] Implement graceful shutdown order and idempotent close behavior in `apps/worker/src/runtime/shutdown.ts`
- [X] T076 [US4] Wire worker startup and shutdown signals to queue runtime lifecycle in `apps/worker/src/index.ts`
- [X] T077 [US4] Expose redacted queue readiness through API readiness route in `apps/api/src/app.ts`
- [X] T078 [US4] Add queue readiness dependency adapter for API route composition in `apps/api/src/provider.ts`
- [X] T079 [US4] Update worker README for readiness and shutdown lifecycle in `apps/worker/README.md`
- [X] T080 [US4] Update API README for readiness response changes in `apps/api/README.md`

**Checkpoint**: US4 proves queue runtime can report readiness and close active handles without leaking connection details.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Final validation, documentation freshness, and no-forbidden-token gates across the queue-runtime slice.

- [X] T081 [P] Run targeted queue contract tests in `tests/contract/queue-runtime.contract.test.ts`
- [X] T082 [P] Run targeted queue integration tests in `tests/integration/queue-outbox-publisher.test.ts`, `tests/integration/import-normalization-queue.test.ts`, and `tests/integration/queue-retry-behavior.test.ts`
- [X] T083 [P] Run targeted readiness and shutdown tests in `tests/integration/queue-readiness.test.ts` and `tests/unit/queue-runtime-shutdown.test.ts`
- [X] T084 Run `git diff --check` from repository root `.`
- [X] T085 Run `pnpm typecheck` from repository root `.`
- [X] T086 Run `pnpm test` from repository root `.`
- [X] T087 Run `pnpm lint` from repository root `.`
- [X] T088 Run implementation-token scan `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i` from repository root `.`
- [X] T089 Verify README inventories are current for `apps/api/README.md`, `apps/worker/README.md`, `packages/contracts/README.md`, and `packages/db/README.md`
- [X] T090 Record final validation results and remaining queue-runtime blockers in `specs/002-bullmq-queue-runtime/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup and blocks all user stories.
- **US1 (Phase 3)**: Depends on Foundational. This is the MVP queue proof.
- **US2 (Phase 4)**: Depends on Foundational and can run alongside US1 after queue contracts exist, but source-route replacement depends on US1 handoff decisions.
- **US3 (Phase 5)**: Depends on Foundational and is safer after US1/US2 runtime wrappers exist.
- **US4 (Phase 6)**: Depends on Foundational and can proceed in parallel with US3 after registries exist.
- **Polish (Phase 7)**: Depends on desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: No dependency on other stories after Foundation.
- **US2 (P1)**: No dependency on US1 for task-client tests, but route integration should follow US1 outbox decisions.
- **US3 (P2)**: Depends on worker wrapper and publisher code from US1/US2.
- **US4 (P2)**: Depends on queue registry, worker registry, QueueEvents, and Redis lifecycle from Foundation.

### Within Each User Story

- Tests must be written and fail before implementation.
- Contracts and schemas before producers/consumers.
- Repositories before runtime services that persist state.
- Runtime services before API route integration.
- README updates before completion report.

## Parallel Execution Examples

### US1

```text
Task: "T030 [P] [US1] Add failing outbox pending-to-sent integration test in tests/integration/queue-outbox-publisher.test.ts"
Task: "T031 [P] [US1] Add failing worker consume integration test in tests/integration/import-normalization-queue.test.ts"
Task: "T033 [P] [US1] Add failing repository unit tests in tests/unit/queue-outbox-repository.test.ts"
```

### US2

```text
Task: "T045 [P] [US2] Add failing API task client BullMQ enqueue test in tests/integration/api-task-client.test.ts"
Task: "T047 [P] [US2] Add failing source scan test in tests/unit/queue-boundary-imports.test.ts"
Task: "T048 [P] [US2] Add failing consumer payload parse test in tests/unit/queue-worker-payload-boundary.test.ts"
```

### US3

```text
Task: "T058 [P] [US3] Add failing BullMQ retry integration test in tests/integration/queue-retry-behavior.test.ts"
Task: "T059 [P] [US3] Add failing final validation error integration test in tests/integration/queue-final-failure.test.ts"
Task: "T061 [P] [US3] Add failing provider-backed-code guard test in tests/unit/queue-provider-gate.test.ts"
```

### US4

```text
Task: "T070 [P] [US4] Add failing Redis reachable readiness integration test in tests/integration/queue-readiness.test.ts"
Task: "T071 [P] [US4] Add failing Redis unavailable readiness test in tests/integration/queue-readiness-unavailable.test.ts"
Task: "T072 [P] [US4] Add failing graceful shutdown order test in tests/unit/queue-runtime-shutdown.test.ts"
```

## Implementation Strategy

### MVP First (US1 Only)

1. Complete Phase 1 and Phase 2.
2. Complete Phase 3 for `queue_outbox -> BullMQ -> import-normalization`.
3. Stop and validate US1 independently with real Redis/BullMQ and Postgres.
4. Do not claim full queue runtime until US2 task-client boundary and US4 lifecycle are complete.

### Incremental Delivery

1. Foundation: queue contracts, runtime registries, outbox repository boundary.
2. US1: durable source import continuation.
3. US2: typed API/business enqueue boundary.
4. US3: retry/failure classification.
5. US4: readiness and graceful shutdown.
6. Polish: full validation and README freshness gates.

### Parallel Team Strategy

After Foundation, one developer can finish US1 outbox/import runtime while another completes US2 task-client tests and a third handles US4 lifecycle tests. US3 should integrate after the worker wrapper and publisher are concrete enough to classify real errors.
