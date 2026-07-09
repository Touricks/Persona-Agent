# Tasks: Redis/BullMQ Outbox Foundation

**Input**: Design documents from `specs/005-redis-bullmq-outbox/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`

**Tests**: Required by Task 5 acceptance: queue payload parsing, deterministic job ids, Redis enqueue/depth, Postgres outbox replay, worker run idempotency, readiness, and boundary scans.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Phase 1: Setup

**Purpose**: Add queue runtime dependencies and scripts.

- [X] T001 Add BullMQ, IORedis, Pino, pg, and workspace contract dependency to `apps/worker/package.json`
- [X] T002 Add root `worker:check` script in `package.json`
- [X] T003 Add queue contract export in `packages/contracts/package.json`

---

## Phase 2: Foundational

**Purpose**: Create queue contract and test surfaces before runtime implementation.

- [X] T004 Create queue payload schemas in `packages/contracts/src/queue.ts`
- [X] T005 Export queue contracts from `packages/contracts/src/index.ts`
- [X] T006 Create failing worker runtime tests in `apps/worker/src/queue-runtime.test.ts`
- [X] T007 Create worker runtime typed errors in `apps/worker/src/errors.ts`

**Checkpoint**: Tests should exist before runtime implementation and fail until queue client, outbox, and worker run helpers are implemented.

---

## Phase 3: User Story 1 - Publish Typed Queue Tasks Deterministically (Priority: P1)

**Goal**: Enqueue validated queue tasks with deterministic BullMQ job ids.

**Independent Test**: Redis integration tests enqueue the same task twice and observe one deterministic job id.

### Implementation for User Story 1

- [X] T008 [US1] Implement queue registry and idempotency helpers in `apps/worker/src/queue-registry.ts`
- [X] T009 [US1] Implement Redis config helpers in `apps/worker/src/redis-config.ts`
- [X] T010 [US1] Implement typed BullMQ task client in `apps/worker/src/bullmq-task-client.ts`
- [X] T011 [US1] Add deterministic enqueue assertions in `apps/worker/src/queue-runtime.test.ts`

**Checkpoint**: Typed task client validates payloads and deduplicates Redis jobs.

---

## Phase 4: User Story 2 - Replay Durable Outbox Rows Into BullMQ (Priority: P1)

**Goal**: Claim pending outbox rows, publish to BullMQ, and update durable state.

**Independent Test**: Postgres + Redis integration tests move a pending row to sent and prove replay does not duplicate jobs.

### Implementation for User Story 2

- [X] T012 [US2] Implement outbox repository in `apps/worker/src/outbox-repository.ts`
- [X] T013 [US2] Implement outbox publisher in `apps/worker/src/outbox-publisher.ts`
- [X] T014 [US2] Add outbox replay assertions in `apps/worker/src/queue-runtime.test.ts`

**Checkpoint**: Outbox replay is durable and idempotent.

---

## Phase 5: User Story 3 - Record Idempotent Worker Attempts (Priority: P1)

**Goal**: Record worker attempt lifecycle and skip duplicate attempts.

**Independent Test**: Postgres integration tests execute the same job attempt twice and verify side effects occur once.

### Implementation for User Story 3

- [X] T015 [US3] Implement worker run repository and wrapper in `apps/worker/src/worker-run-repository.ts`
- [X] T016 [US3] Implement Redis readiness/depth helper in `apps/worker/src/readiness.ts`
- [X] T017 [US3] Export worker runtime APIs from `apps/worker/src/index.ts`
- [X] T018 [US3] Add worker idempotency and readiness assertions in `apps/worker/src/queue-runtime.test.ts`
- [X] T019 [US3] Update `apps/worker/README.md` with files, logic, dependencies, and consumers
- [X] T020 [US3] Update `packages/contracts/README.md` for queue schemas and consumers

**Checkpoint**: Worker attempt logging and readiness helpers pass.

---

## Phase 6: Polish & Validation

**Purpose**: Validate the full Task 5 slice and record completion.

- [X] T021 Run `docker compose ps`, Redis ping, `pnpm install --frozen-lockfile`, `pnpm worker:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
- [X] T022 Run scans for TODO/FIXME/stub/placeholder/mock/fake/dummy, in-memory queues, Redis-as-product-truth shortcuts, and direct BullMQ construction outside the worker runtime boundary
- [X] T023 Write Task 5 summary in `docs/logs/task_summary/005-redis-bullmq-outbox.md`
- [X] T024 Commit Task 5 changes after validation passes

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 Setup has no dependencies.
- Phase 2 Foundational depends on Phase 1.
- User Story 1 depends on queue contracts and tests.
- User Story 2 depends on the typed task client from User Story 1.
- User Story 3 depends on Postgres test infrastructure and worker runtime types.
- Polish depends on all desired user stories being complete.

### User Story Dependencies

- **US1**: Can start after contract/test surfaces exist.
- **US2**: Can start after typed task client exists.
- **US3**: Can start after shared failure classification and DB helpers exist.

### Parallel Opportunities

- Queue contracts and runtime errors can be drafted in parallel.
- Outbox repository and worker run repository can be developed in parallel after DB test setup exists.
- README updates can happen after exports stabilize.

## Implementation Strategy

### MVP First

1. Add dependencies and scripts.
2. Add queue contracts and failing integration tests.
3. Implement queue registry, Redis config, and task client.
4. Implement outbox repository and publisher.
5. Implement worker run repository/wrapper and readiness helper.
6. Update READMEs, validate, and commit.
