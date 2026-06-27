# Queue Outbox Contracts

## Purpose

The queue outbox is the durable handoff between Postgres product truth and
Redis/BullMQ runtime work. A user command is considered accepted only after the
durable command state is recorded. BullMQ publication can be retried from the
outbox if Redis is unavailable or a worker is down.

## Table Contract

`queue_outbox` rows must support these logical fields:

| Field | Meaning |
| --- | --- |
| `id` | Stable outbox id |
| `workspaceId` | Workspace owning the command |
| `sourceDocumentId` | Optional source document reference |
| `queueName` | Target queue name from contracts |
| `jobId` | Deterministic BullMQ job id |
| `payload` | Strict target queue payload |
| `status` | Publication state |
| `attempts` | Publish attempts, not handler attempts |
| `lastErrorCode` | Redacted final or retryable error code |
| `lastErrorMessage` | Redacted operator-facing message |
| `publishedAt` | Time BullMQ enqueue was committed and row marked sent |
| `createdAt` | Creation time |
| `updatedAt` | Last status update |

Existing DB Import Foundation fields may be migrated forward if missing
`lastErrorCode`, `lastErrorMessage`, or `publishedAt`.

## Status State Machine

```text
pending
  -> publishing
  -> sent

publishing
  -> failed_retryable
  -> publishing
  -> sent

publishing
  -> failed_final
```

Rules:

- `sent` rows are terminal for the same `jobId`.
- `failed_final` rows are terminal until a human or migration explicitly resets
  them.
- `failed_retryable` rows can be picked up by publisher retry.
- A stuck `publishing` row may be reclaimed only by an explicit stale-publish
  policy.

## Repository Contract

Required methods:

- `createOutboxEntry(input)`
- `getOutboxEntry(outboxId)`
- `listPendingOutboxEntries(limit)`
- `markOutboxPublishing(outboxId, expectedStatus)`
- `markOutboxSent(outboxId, publishedAt)`
- `markOutboxFailedRetryable(outboxId, error)`
- `markOutboxFailedFinal(outboxId, error)`

Concurrency:

- Publisher must claim rows atomically.
- Two publishers must not enqueue the same pending row twice.
- If BullMQ reports a duplicate job id for an already-created job, publisher may
  mark the row sent after verifying job existence.

## Publisher Contract

Input:

```text
{
  outboxId,
  workspaceId,
  publisherPolicyVersion
}
```

Output:

```text
{
  outboxId,
  queueName,
  jobId,
  status,
  published,
  retryable,
  errorCode
}
```

Behavior:

- Reads row from Postgres.
- Parses `payload` with target queue schema.
- Enqueues BullMQ job using row `queueName` and `jobId`.
- Marks row `sent` after successful enqueue.
- Marks row `failed_final` for invalid payload or unsupported queue.
- Marks row `failed_retryable` for Redis dependency errors.

## Source Import Handoff

The source import route or import service writes:

- SourceDocument row.
- Optional initial canonical timeline/import quality rows if importer performs
  synchronous parse.
- QueueOutboxEntry targeting `import-normalization`.

Queue runtime implementation may keep synchronous parse readback for current UI
compatibility only if the durable outbox and real queue path are also proven.
The final queue-backed claim requires BullMQ consume and DB side effects through
the worker path.
