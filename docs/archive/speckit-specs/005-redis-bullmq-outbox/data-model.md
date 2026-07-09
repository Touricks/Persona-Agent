# Data Model: Redis/BullMQ Outbox Foundation

## QueueTask

- `queueName`: one of the architecture queue names.
- `jobName`: the single job type allowed for that queue.
- `payload`: Zod-validated payload object for the job.

## QueueDefinition

- `queueName`
- `jobName`
- `schema`
- `workerName`
- `buildIdempotencyKey(payload)`

## QueueOutboxRow

- `id`
- `workspaceId`
- `queueName`
- `jobName`
- `jobId`
- `payload`
- `status`: `pending`, `publishing`, `sent`, `failed_retryable`, or `failed_final`
- `attemptCount`
- `nextAttemptAt`
- `lastErrorRedacted`
- `createdAt`
- `updatedAt`

## WorkerRun

- `id`
- `workspaceId`
- `queueName`
- `jobId`
- `workerName`
- `status`: `started`, `succeeded`, `retryable_failed`, `final_failed`, or `cancelled`
- `attemptNumber`
- `startedAt`
- `finishedAt`
- `redactedError`
- `metrics`

## FailureClassification

- `retryable_dependency`
- `retryable_provider`
- `final_validation`
- `final_invariant`
- `cancelled`

## Boundary Rules

- Redis/BullMQ owns runtime delivery only.
- `queue_outbox` owns durable publication intent.
- `worker_runs` owns worker attempt observability.
- Domain product truth remains in domain tables and later repository slices.
- Business code should call the typed task client or outbox publisher; it should not construct BullMQ primitives directly.
