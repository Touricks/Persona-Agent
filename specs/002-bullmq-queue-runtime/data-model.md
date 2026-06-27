# Data Model: BullMQ Queue Runtime

## Model Groups

| Layer | Entities | Purpose |
| --- | --- | --- |
| Contract Layer | QueueDefinition, JobPayload, DeterministicJobId | Cross-process job identity and validation |
| Handoff Layer | QueueOutboxEntry, OutboxPublishResult | Durable DB-to-queue publication |
| Runtime Layer | RedisConnectionRole, QueueRuntimeRegistry, WorkerRuntimeRegistry, QueueEventsRuntime | BullMQ lifecycle and observability |
| Execution Layer | WorkerJobContext, RetryClassification, JobExecutionResult | Handler execution, retries, and side effects |
| Readiness Layer | QueueReadinessReport, QueueHealthSnapshot, ShutdownReport | Local diagnostics and graceful shutdown |

## Contract Layer

### QueueDefinition

Fields: `queueName`, `payloadSchemaName`, `attempts`, `backoff`, `concurrency`,
`timeoutMs`, `retention`, `requiresProvider`, `handlerStatus`.

Relationships:

- Owns one JobPayload schema.
- Produces a DeterministicJobId from payload fields.
- Maps to one BullMQ Queue and optionally one Worker.

Validation:

- `queueName` must be in `packages/contracts` queue-name constants.
- `attempts` is greater than zero.
- Provider queues set `requiresProvider: true`.
- Non-implemented domain handlers may be registered as contract/registry only
  but must not claim runtime-complete behavior.

### JobPayload

Fields: `workspaceId`, `correlationId`, queue-specific domain ids, policy or
schema version, and optional provider/domain fields.

Relationships:

- Parsed by producer before enqueue.
- Parsed by consumer before side effects.
- Stored inside QueueOutboxEntry when handoff is durable.

Validation:

- Payload schemas are strict Zod schemas.
- Import normalization requires `workspaceId`, `sourceDocumentId`,
  `importFormat`, and `parserPolicyVersion`.
- Outbox publish requires `outboxId` or a bounded batch selector.
- Payload validation errors classify as final failures.

### DeterministicJobId

Fields: `queueName`, `parts`, `value`, `version`.

Relationships:

- Used as BullMQ `jobId`.
- Stored in QueueOutboxEntry.
- Used by duplicate enqueue and duplicate delivery tests.

Validation:

- Same logical command produces the same value.
- Different queue names do not collide.
- Import normalization format:
  `import:{sourceDocumentId}:{parserPolicyVersion}`.
- Outbox publish format: `outbox:{outboxId}`.

## Handoff Layer

### QueueOutboxEntry

Fields: `id`, `workspaceId`, `sourceDocumentId`, `queueName`, `jobId`,
`payload`, `status`, `attempts`, `lastErrorCode`, `lastErrorMessage`,
`publishedAt`, `createdAt`, `updatedAt`.

Relationships:

- May reference a SourceDocument.
- Is read and updated by OutboxPublisher.
- Creates one BullMQ job per deterministic `jobId`.

Validation:

- `status` is `pending`, `publishing`, `sent`, `failed_retryable`, or
  `failed_final`.
- `jobId` is unique.
- `payload` parses against the target queue's JobPayload schema before publish.
- Sent rows are not republished.

State transitions:

- `pending -> publishing -> sent`
- `pending -> publishing -> failed_retryable`
- `failed_retryable -> publishing -> sent`
- `publishing -> failed_retryable` after transient publish failure
- `publishing -> failed_final` after payload validation failure

### OutboxPublishResult

Fields: `outboxId`, `queueName`, `jobId`, `status`, `published`, `retryable`,
`errorCode`, `publishedAt`.

Validation:

- `published: true` only when BullMQ enqueue succeeds and DB status is `sent`.
- `retryable: false` for invalid payload or unsupported queue.

## Runtime Layer

### RedisConnectionRole

Fields: `role`, `connectionName`, `redisUrl`, `status`, `lastPingAt`.

Relationships:

- Queue producer clients use producer role.
- Workers use worker role.
- QueueEvents use events role.

Validation:

- Secrets are never emitted in readiness reports.
- `pingRedis` returns dependency-unavailable on unreachable Redis.

### QueueRuntimeRegistry

Fields: `queues`, `defaultJobOptions`, `connectionRole`, `startedAt`.

Relationships:

- Creates BullMQ Queue instances.
- Used by TaskClient and OutboxPublisher.
- Closed before Redis connections during shutdown.

Validation:

- Registry is exhaustive for queue names declared in contracts.
- Queue instances use deterministic attempts/backoff defaults.

### WorkerRuntimeRegistry

Fields: `workers`, `handlers`, `concurrency`, `startedAt`, `status`.

Relationships:

- Creates BullMQ Worker instances.
- Wraps handler execution with payload parsing, retry classification, logging,
  and side-effect result capture.

Validation:

- No Worker starts without a registered handler or explicit contract-only
  status.
- Import-normalization worker is runtime-complete in this slice.

### QueueEventsRuntime

Fields: `queueName`, `status`, `startedAt`, `lastEventAt`.

Relationships:

- Observes completed, failed, and stalled events.
- Feeds readiness and logs.

Validation:

- Events are closed before queues and Redis connections.

## Execution Layer

### WorkerJobContext

Fields: `jobId`, `queueName`, `workspaceId`, `attempt`, `correlationId`,
`logger`, `repositories`, `taskClient`, `providerClient`.

Validation:

- `providerClient` is available only for provider-backed jobs after provider
  health passes.
- Handlers use repositories/services, not raw SQL in handler files.

### RetryClassification

Fields: `errorCode`, `retryable`, `final`, `reason`, `recoverability`,
`visibility`.

Validation:

- Payload validation: final, not retryable.
- Persistence transient: retryable.
- Persistence invariant: final.
- Provider transient: retryable.
- Provider contract: final after configured parse attempts.
- Dependency unavailable: retryable when runtime can recover.

### JobExecutionResult

Fields: `queueName`, `jobId`, `status`, `rowsWritten`, `idempotentReplay`,
`durationMs`, `retryClassification`.

Validation:

- Duplicate import-normalization jobs return completed/idempotent success.
- Failed final jobs do not report committed side effects unless those side
  effects are safe and idempotent.

## Readiness Layer

### QueueReadinessReport

Fields: `ok`, `redis`, `queues`, `workers`, `events`, `outboxPublisher`,
`checkedAt`.

Validation:

- No Redis URL, DB URL, provider key, or other secret appears.
- `ok` is false when Redis ping fails or required runtime pieces are not
  started.

### QueueHealthSnapshot

Fields: `queueName`, `waiting`, `active`, `delayed`, `failed`, `completed`,
`paused`.

Validation:

- Counts come from BullMQ queue APIs.
- Errors are redacted and mapped to dependency-unavailable.

### ShutdownReport

Fields: `workersClosed`, `eventsClosed`, `queuesClosed`,
`redisConnectionsClosed`, `dbClosed`, `durationMs`, `forced`.

Validation:

- Shutdown order is workers, QueueEvents, queues, Redis, DB.
- Forced shutdown reports non-zero failure status to the caller.

## Deferred Entities

ProviderTrace publication, EvidenceWindow persistence, ObservationRecord
persistence, PersonaSnapshot commit jobs, PersonaAnswer jobs, and evaluation
rows are registry/contract concerns in this slice unless implementation
explicitly expands beyond import-normalization and outbox-publish.
