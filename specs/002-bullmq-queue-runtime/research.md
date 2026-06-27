# Research: BullMQ Queue Runtime

## Decision: Use BullMQ + Redis as the P0 queue runtime

**Rationale**: `docs/core/architecture/runtime_flow_v1.md`,
`docs/core/architecture/backend_v1.md`, and
`docs/self-use/stage2_docs/queue_runtime_v1.md` all name Redis/BullMQ as the
runtime queue layer. BullMQ gives local-first enqueue/consume, attempts,
backoff, QueueEvents, and worker lifecycle behavior without adding a new
orchestration service.

**Alternatives considered**:

- Postgres-only queue: rejected because the stack already includes Redis/BullMQ
  and a custom scheduler would duplicate queue semantics.
- Temporal or a workflow engine: rejected as too heavy for P0 local runtime.
- Direct handler calls: rejected because it does not prove process-boundary
  background runtime behavior.

## Decision: Keep Postgres as product truth and Redis as runtime state

**Rationale**: PRD/docs/core place durable source, timeline, evidence, commit,
document, and audit state in Postgres. Redis/BullMQ is at-least-once runtime
transport and must not become the only record of accepted user commands.

**Alternatives considered**:

- Store product state in BullMQ job data: rejected because Redis state can be
  evicted or cleared and is not the source of truth.
- Skip durable handoff for local MVP: rejected because DB Import Foundation
  already writes `queue_outbox`, and runtime recovery depends on it.

## Decision: Use transactional outbox for API-to-worker handoff

**Rationale**: The API can commit SourceDocument and outbox rows in one durable
Postgres transaction. A publisher can enqueue to BullMQ after commit and mark
the row sent. This avoids enqueue-inside-transaction races and lets Redis
outages leave a visible pending row rather than losing work.

**Alternatives considered**:

- Enqueue directly from route after DB commit only: accepted only as a task
  client option for non-critical commands, but rejected as the sole import
  continuation path because Redis failure would require ad hoc recovery.
- Enqueue inside DB transaction: rejected because BullMQ cannot participate in
  the Postgres transaction.

## Decision: API code uses a typed task client

**Rationale**: Queue names, payload parsing, attempts, backoff, and job ids are
contracts. A typed task client lets API/business services enqueue without
importing BullMQ classes directly and keeps producer validation centralized.

**Alternatives considered**:

- Route handlers instantiate BullMQ queues: rejected because it spreads runtime
  lifecycle and retry defaults into business code.
- Worker-only enqueue utilities: rejected because API needs a stable boundary
  for commands that do not use outbox.

## Decision: Queue runtime owns Redis/BullMQ lifecycle

**Rationale**: `apps/worker/src/runtime` should be the only place that creates
Redis connections, `Queue`, `Worker`, and `QueueEvents` instances. This makes
readiness and shutdown testable and prevents leaked connections across tests or
local sessions.

**Alternatives considered**:

- One connection per handler: rejected because shutdown and observability become
  inconsistent.
- Shared global client in packages: rejected because runtime lifecycle belongs
  to apps, while packages own contracts and persistence boundaries.

## Decision: Deterministic job ids are contract helpers

**Rationale**: BullMQ duplicate suppression and handler idempotency need stable
keys. Job id generation must be tested directly for source import, outbox
publish, and future evidence/provider/commit jobs.

**Alternatives considered**:

- Random job ids: rejected because retries and duplicates would create multiple
  jobs for the same durable command.
- Derive ids inside each route/handler: rejected because format drift would be
  likely.

## Decision: Retry classification is a runtime contract

**Rationale**: Payload validation and business invariants should fail final,
while transient dependency errors should retry. Provider transient and provider
contract failures need distinct behavior when provider-backed jobs are later
wired.

**Alternatives considered**:

- Let thrown errors use BullMQ defaults only: rejected because schema errors
  could retry uselessly and transient failures could be misreported.
- Encode retry decisions in every handler: rejected because it duplicates policy
  and weakens observability.

## Decision: First real queue proof is import-normalization

**Rationale**: DB Import Foundation already created source import, canonical
timeline, import quality, and outbox persistence. Import normalization is the
smallest end-to-end queue proof that touches Redis/BullMQ and durable DB
side effects without requiring provider availability.

**Alternatives considered**:

- Start with provider extraction: rejected because it requires provider health,
  trace persistence, and provider schema work beyond this queue runtime slice.
- Start with evaluation jobs: rejected because they do not prove the critical
  user source-import path.

## Decision: Provider health is conditional in this slice

**Rationale**: Queue runtime itself does not need external model calls. The
constitution requires provider health before provider-backed implementation,
so the quickstart gates provider checks only if provider-backed job code is
touched.

**Alternatives considered**:

- Always require provider health for queue runtime: rejected because it would
  block Redis/BullMQ infrastructure work that does not call providers.
- Never require provider health for queued work: rejected because future
  provider-backed handlers must not use sample output.

## Decision: Use current manifest Node floor for implementation compatibility

**Rationale**: The current root manifest declares Node.js `>=24.14.0` after the
local pnpm runner compatibility check, while docs/core still records the
original `>=25` target. The queue runtime should avoid Node 25-only APIs so it
passes under the current manifest floor.

**Alternatives considered**:

- Revert to Node `>=25` during this planning step: rejected because the user
  explicitly tested lowering the project declaration.
- Treat the mismatch as unresolved clarification: rejected because the current
  manifest is the executable project contract for validation.
