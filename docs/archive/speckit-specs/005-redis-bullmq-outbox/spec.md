# Feature Specification: Redis/BullMQ Outbox Foundation

**Feature Branch**: `005-redis-bullmq-outbox`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 5: implement Redis/BullMQ/outbox foundation from `docs/persona_memory_v10/product/PRD_v10.md` and `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`.

## User Scenarios & Testing

### User Story 1 - Publish Typed Queue Tasks Deterministically (Priority: P1)

API and worker code can enqueue only validated PersonaMemory queue tasks through a typed task client. Duplicate task requests produce the same BullMQ job id so Redis delivery is idempotent.

**Why this priority**: Every long-running workflow after source import depends on a validated queue payload and deterministic job id.

**Independent Test**: Queue tests parse all P0 payload schemas and enqueue the same task twice against Redis, proving one deterministic BullMQ job id is used.

**Acceptance Scenarios**:

1. **Given** a valid profile-build task payload, **When** the typed task client enqueues it twice, **Then** both calls return the same deterministic job id.
2. **Given** an invalid queue payload, **When** it is parsed, **Then** Zod rejects it before Redis publication.

---

### User Story 2 - Replay Durable Outbox Rows Into BullMQ (Priority: P1)

Committed `queue_outbox` rows can be claimed and published to BullMQ so Redis outages do not lose workflow intent.

**Why this priority**: Postgres owns durable workflow intent; Redis is replayable runtime transport.

**Independent Test**: Outbox integration tests use local Postgres and Redis to claim a pending row, publish it, mark it sent, and prove replay does not create duplicate jobs.

**Acceptance Scenarios**:

1. **Given** a pending outbox row, **When** the outbox publisher runs, **Then** the row moves through `publishing` to `sent` and BullMQ receives the job.
2. **Given** a row already sent, **When** the publisher runs again, **Then** it does not republish or create a second job.

---

### User Story 3 - Record Idempotent Worker Attempts (Priority: P1)

Worker wrappers can record attempt lifecycle in `worker_runs` and prevent duplicate execution for the same job attempt.

**Why this priority**: At-least-once delivery must not create repeated side effects when the same attempt is replayed.

**Independent Test**: Worker run tests use local Postgres to execute the same job attempt twice and verify the handler side effect occurs once while `worker_runs` records a single attempt.

**Acceptance Scenarios**:

1. **Given** a first job attempt, **When** the worker wrapper runs, **Then** it records `started` and then `succeeded`.
2. **Given** the same job id and attempt number again, **When** the worker wrapper runs, **Then** it skips the handler and returns duplicate-attempt status.

### Edge Cases

- Redis is unavailable: direct enqueue reports dependency failure; outbox row remains replayable.
- Invalid payload in an outbox row: publisher marks the row `failed_final`.
- Transient publish failure: publisher marks the row `failed_retryable` with redacted error text.
- Handler throws final validation/invariant error: worker run records final failure.
- Handler throws retryable dependency/provider error: worker run records retryable failure.
- No business code may construct BullMQ queues or workers outside the typed worker runtime surface.

## Requirements

### Functional Requirements

- **FR-001**: `packages/contracts` MUST expose Zod schemas and types for the queue payloads listed in `03-redis-worker-runtime.md`.
- **FR-002**: `apps/worker` MUST expose a typed task client that parses queue tasks before enqueueing them.
- **FR-003**: The task client MUST generate deterministic BullMQ job ids from stable idempotency keys.
- **FR-004**: `apps/worker` MUST expose an outbox repository and publisher that move `queue_outbox` rows through the documented state machine.
- **FR-005**: The outbox publisher MUST use the typed task client rather than direct queue construction.
- **FR-006**: `apps/worker` MUST expose worker run logging helpers that write `worker_runs` start/finish rows and skip duplicate job attempts.
- **FR-007**: Runtime errors MUST be classified as retryable dependency, retryable provider, final validation, final invariant, or cancelled.
- **FR-008**: Readiness helpers MUST prove Redis ping and queue depth visibility.
- **FR-009**: Module READMEs for touched direct modules MUST list current files, business logic, dependencies, and consumers.

### Key Entities

- **QueueTask**: A validated queue name, job name, and payload contract.
- **QueueDefinition**: Mapping from queue name to job name and payload schema.
- **DeterministicJobId**: Stable BullMQ job id derived from the task idempotency key.
- **QueueOutboxRow**: Durable Postgres publication intent.
- **OutboxPublisher**: Replayer that publishes pending rows and updates state.
- **WorkerRunRepository**: Persistence helper for worker attempt observability.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Redis integration tests prove deterministic enqueue and queue depth visibility.
- **SC-002**: Postgres + Redis integration tests prove outbox replay and no duplicate jobs.
- **SC-003**: Postgres integration tests prove duplicate worker attempts do not re-run handlers.
- **SC-004**: `pnpm worker:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-005**: Scans show no internal mocks/in-memory queues and no direct BullMQ construction outside the worker runtime boundary.

## Assumptions

- Task 5 implements runtime foundation only; domain-specific import/profile/chat handlers are added in later slices.
- Task 5 may add BullMQ, IORedis, Pino, and PostgreSQL dependencies to `apps/worker`.
- The local Redis and Postgres services are available through `.env.local` or repository Docker defaults.
