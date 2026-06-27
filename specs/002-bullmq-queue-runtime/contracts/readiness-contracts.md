# Readiness And Shutdown Contracts

## Readiness Boundary

Queue readiness may be exposed through `GET /ready`, `GET /api/ready`, or a
runtime helper consumed by those routes. It must be redacted and must not expose
DB URLs, Redis URLs, provider keys, or provider endpoint secrets.

## Readiness Response Shape

```text
{
  ok,
  checkedAt,
  dependencies: {
    postgres: { ok, recoverability },
    redis: { ok, recoverability },
    queues: [
      { queueName, ok, waiting, active, delayed, failed }
    ],
    workers: [
      { queueName, registered, running }
    ],
    queueEvents: [
      { queueName, running }
    ],
    outboxPublisher: { registered, running }
  }
}
```

Rules:

- `ok` is false if Postgres or Redis ping fails.
- `ok` is false if a required runtime-complete queue lacks a worker.
- Queue depth counts come from BullMQ APIs.
- Provider readiness is omitted unless provider-backed jobs are started.
- Error messages are redacted to error codes and recoverability values.

## Shutdown Contract

Shutdown order:

1. Stop accepting new jobs.
2. Close BullMQ Workers with local timeout.
3. Close QueueEvents.
4. Close Queue producer clients.
5. Close Redis connections.
6. Close DB pool.

Report shape:

```text
{
  workersClosed,
  queueEventsClosed,
  queuesClosed,
  redisConnectionsClosed,
  dbClosed,
  durationMs,
  forced,
  errors
}
```

Rules:

- A normal local shutdown returns `forced: false`.
- Timeout or close error returns `forced: true` and a non-empty redacted error
  list.
- Shutdown is idempotent; a second shutdown call returns closed status without
  throwing.

## Runtime Dependency Failures

| Dependency | Failure response |
| --- | --- |
| Postgres unavailable | `dependency_unavailable`, retry recoverability |
| Redis unavailable | `dependency_unavailable`, retry recoverability |
| Queue missing | final configuration error |
| Worker missing for required queue | readiness false |
| QueueEvents unavailable | readiness degraded unless events are mandatory |
| Provider unavailable | implementation blocker only for provider-backed jobs |

## Validation Requirements

- Test Redis reachable path.
- Test Redis unavailable path without exposing Redis URL.
- Test worker runtime shutdown closes active handles.
- Test readiness reports queue status without secrets.
