# Feature Specification: BullMQ Queue Runtime

**Feature Branch**: `002-bullmq-queue-runtime`

**Created**: 2026-06-27

**Status**: Draft

**Input**: User description: "Implement the queue runtime gap defined by
docs/core after the DB Import Foundation slice is complete or explicitly
verified. Make background work real queue-backed runtime behavior instead of
direct handler calls or DTO-only job functions. Prove BullMQ/Redis enqueue,
consume, retry classification, idempotency, shutdown, and durable DB handoff
through the queue_outbox path."

**Product And Design Sources**:

- `docs/prd/PRD_v8.md`
- `docs/prd/Appendix_v8.md`
- `docs/core/architecture/runtime_flow_v1.md`
- `docs/core/architecture/backend_v1.md`
- `docs/core/contracts/contract_mapping_v1.md`
- `docs/core/testing/test_strategy_v1.md`
- `docs/core/implementation/runbook_local_dev.md`
- `docs/self-use/stage2_docs/queue_runtime_v1.md`

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Queue Source Import Continuation (Priority: P1)

As a developer operating the local v8 pipeline, I need source import to create a
durable outbox request and enqueue a real BullMQ import-normalization job so
that source import continuation is recoverable across API and worker process
boundaries.

**Why this priority**: DB Import Foundation already persists SourceDocument and
queue_outbox rows. The next runtime gap is proving that durable handoff becomes
a real Redis/BullMQ job instead of route-local synthesis or direct function
dispatch.

**Independent Test**: Import a source through the API or repository-backed
handoff, publish the pending outbox row, assert one real BullMQ job exists with
the deterministic job id, run a worker, and verify durable timeline/quality rows
are written.

**Acceptance Scenarios**:

1. **Given** a pending `queue_outbox` row for `import-normalization`, **When**
   the outbox publisher runs, **Then** it enqueues exactly one BullMQ job and
   marks the outbox row sent without losing the SourceDocument.
2. **Given** a real Redis queue containing an `import-normalization` job,
   **When** the worker consumes it, **Then** canonical timeline and import
   quality side effects are written through repositories.
3. **Given** the same outbox row or BullMQ job is processed more than once,
   **When** the publisher or worker retries, **Then** duplicate canonical
   timeline rows and duplicate outbox sends are not created.

---

### User Story 2 - Typed Queue Runtime Boundary (Priority: P1)

As a backend developer, I need API and business services to use a typed task
client and shared queue registry rather than importing BullMQ classes directly
so that queue names, payload parsing, job ids, retries, and lifecycle behavior
stay consistent.

**Why this priority**: Queue names and payloads are cross-process contracts.
Direct BullMQ usage spread across route handlers would bypass contract parsing
and make retries/idempotency inconsistent.

**Independent Test**: Parse valid and invalid payloads through
`packages/contracts`, enqueue through the API task client, and verify the
expected queue name, job id, attempts, backoff, and payload version are used.

**Acceptance Scenarios**:

1. **Given** a valid job payload, **When** the task client enqueues it, **Then**
   it passes contract parsing and creates one BullMQ job with the expected
   deterministic `jobId`.
2. **Given** an invalid job payload, **When** producer or consumer boundary
   parsing runs, **Then** no job side effect is committed and the validation
   failure is classified as final.
3. **Given** application code outside queue runtime files, **When** source is
   scanned, **Then** it does not instantiate BullMQ `Queue`, `Worker`, or
   `QueueEvents` directly.

---

### User Story 3 - Retry And Failure Classification (Priority: P2)

As an operator debugging local runtime failures, I need retryable and final
errors to be classified consistently so that transient Redis/Postgres/provider
failures retry while schema or validation failures fail final with visible
audit/log information.

**Why this priority**: BullMQ is at-least-once. Without explicit error
classification, jobs may either retry invalid input forever or drop transient
dependency failures.

**Independent Test**: Run queue worker tests that force retryable persistence or
dependency errors and final validation errors, then verify BullMQ attempts and
job failure state match the policy.

**Acceptance Scenarios**:

1. **Given** a transient persistence or dependency-unavailable error, **When** a
   job handler fails, **Then** the queue runtime classifies it as retryable and
   BullMQ schedules another attempt according to the queue policy.
2. **Given** a schema validation error, **When** a job handler receives the
   payload, **Then** the job fails final and does not write partial side
   effects.
3. **Given** provider-backed job code is touched in this slice, **When**
   implementation begins, **Then** provider health is checked first and
   unavailable provider config blocks implementation rather than using sample
   output.

---

### User Story 4 - Readiness And Graceful Shutdown (Priority: P2)

As a developer running local services, I need worker readiness and shutdown to
be explicit so that Redis, BullMQ queue/event/worker clients, and DB pools close
in order and `/ready` can report queue readiness without secrets.

**Why this priority**: Runtime correctness includes process lifecycle, not just
successful job functions. Local development must not leave stale connections or
claim queue readiness when Redis is down.

**Independent Test**: Start queue runtime against local Redis/Postgres, verify
readiness, then shutdown and assert workers, QueueEvents, queues, Redis
connections, and DB pool close in the documented order.

**Acceptance Scenarios**:

1. **Given** Redis is reachable, **When** queue readiness runs, **Then** it
   reports ready queue runtime status without exposing connection strings or
   secrets.
2. **Given** Redis is unavailable, **When** readiness runs or an API enqueue is
   attempted without a durable outbox fallback, **Then** the system returns a
   typed dependency-unavailable result.
3. **Given** shutdown is requested, **When** the worker runtime stops, **Then**
   it closes workers, queue events, queues, Redis connections, and DB pool in
   order.

### Edge Cases

- Redis is unavailable while the API successfully writes a durable outbox row.
- Worker starts while Redis is reachable but Postgres is unavailable.
- A BullMQ job is delivered twice after a worker crash.
- A job crashes after some DB rows already exist.
- Old worker code receives a newer payload schema version.
- Outbox publish succeeds in BullMQ but process exits before marking the row
  sent.
- QueueEvents connection fails while queue producer/worker connections remain
  healthy.
- Provider-backed queue contracts exist but provider implementation is not in
  this slice.
- `pnpm` script execution is blocked by build approval policy even though direct
  script bodies pass.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST use `docs/core` and
  `docs/self-use/stage2_docs/queue_runtime_v1.md` as implementation authority
  for this queue-runtime slice.
- **FR-002**: System MUST keep OpenAPI generation out of scope and treat
  `docs/core/contracts/contract_mapping_v1.md` as the behavior-level API source
  of truth.
- **FR-003**: System MUST define queue names, payload schemas, and queue-related
  constants in `packages/contracts` before API or worker runtime consumes them.
- **FR-004**: API and business services MUST enqueue through a typed task client
  rather than importing BullMQ classes directly.
- **FR-005**: Queue runtime MUST provide Redis connection factory, queue
  registry, worker registry, QueueEvents lifecycle, readiness, and graceful
  shutdown behavior.
- **FR-006**: Source import continuation MUST use durable `queue_outbox` handoff
  and/or BullMQ enqueue with deterministic job ids.
- **FR-007**: Outbox publisher MUST publish pending rows, avoid republishing sent
  rows, and persist publish status transitions.
- **FR-008**: Import-normalization worker MUST consume a real BullMQ job and
  write canonical timeline and import quality side effects through
  repositories.
- **FR-009**: Duplicate import-normalization jobs MUST be idempotent and must
  not duplicate canonical timeline, import quality, or outbox rows.
- **FR-010**: Runtime MUST classify payload validation, persistence transient,
  persistence invariant, provider transient, provider contract, and dependency
  unavailable failures into retryable or final categories.
- **FR-011**: Retryable errors MUST be retried using BullMQ attempts/backoff
  policy; final validation errors MUST fail final without partial side effects.
- **FR-012**: Worker shutdown MUST close workers, QueueEvents, queue producer
  clients, Redis connections, and DB pool in a documented order.
- **FR-013**: `/ready` or an equivalent readiness boundary MUST report
  DB/Redis/queue readiness without exposing secrets.
- **FR-014**: Final runtime chain MUST NOT use in-memory queue fallback, fake
  task clients, sample job output, or direct function calls as a substitute for
  Redis/BullMQ integration.
- **FR-015**: Tests MAY replace BullMQ/Redis only in narrow unit tests for true
  boundary behavior; final integration proof MUST use real Redis/BullMQ or an
  explicitly isolated equivalent.
- **FR-016**: No `TODO`, `FIXME`, `stub`, `placeholder`, `mock`, `fake`, or
  `dummy` tokens may remain in implementation files under `apps/` or
  `packages/`.
- **FR-017**: Implementation preflight MUST inspect `.env`/`.env.local`, verify
  DB readiness, verify Redis readiness, and run provider health only when
  provider-backed job code is touched.
- **FR-018**: Every changed direct module under `apps/` or `packages/` MUST
  update or verify its local README inventory in the same change.

### Key Entities *(include if feature involves data)*

- **QueueDefinition**: Runtime definition for one queue name, payload schema,
  attempts, backoff, concurrency, timeout, and retention defaults.
- **JobPayload**: Cross-process command payload validated at producer and
  consumer boundaries.
- **DeterministicJobId**: Stable BullMQ job id derived from queue name and
  domain ids such as `sourceDocumentId`.
- **TaskClient**: Typed API/business boundary for enqueueing jobs and reporting
  dependency-unavailable errors.
- **QueueOutboxEntry**: Durable Postgres handoff row storing queue name, job id,
  payload, status, attempts, timestamps, and publish outcome.
- **OutboxPublisher**: Runtime service that reads pending outbox rows, enqueues
  BullMQ jobs, and persists sent or retryable failure status.
- **WorkerRuntime**: Composition root for Redis connections, Queue instances,
  Worker instances, QueueEvents, handlers, readiness, and shutdown.
- **RetryClassification**: Policy result deciding whether an error retries,
  fails final, or marks runtime not ready.
- **QueueReadinessReport**: Redacted health view for Redis, queue registry,
  worker registry, QueueEvents, and outbox publisher.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Targeted queue-runtime tests prove one real Redis/BullMQ
  enqueue/consume path from outbox publish through import-normalization side
  effects.
- **SC-002**: Duplicate outbox publish or duplicate import-normalization job
  produces no duplicate canonical timeline rows.
- **SC-003**: Retry classification tests prove at least one retryable dependency
  error retries and one payload validation error fails final.
- **SC-004**: Worker shutdown test proves worker, events, queues, Redis
  connections, and DB pool close without leaving active handles.
- **SC-005**: `/ready` or equivalent readiness test reports Redis/queue status
  without secrets.
- **SC-006**: Validation commands for this slice include `git diff --check`,
  typecheck, test, targeted queue tests, and implementation-token scan.

## Assumptions

- DB Import Foundation is complete or explicitly verified before implementation
  starts.
- Local runtime dependencies use this repository's Docker Compose Postgres on
  host `5433` and Redis on host `6380`.
- Queue runtime implementation starts with `import-normalization` and
  `outbox-publish`; later provider, evidence, commit, answer, and evaluation
  queues can reuse the same runtime registry.
- Provider-backed job implementation is not required for the first queue
  runtime proof unless implementation chooses to touch provider-backed handler
  code.
- The current package manifest lowered the local Node floor to `>=24.14.0`; the
  queue runtime must not depend on Node 25-only APIs unless docs/core is amended
  back to a stricter release target.
