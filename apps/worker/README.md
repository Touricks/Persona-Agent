# apps/worker

Status: Task 10 Redis/BullMQ/outbox foundation with Profile Build skeleton handler.

## Code Files

- `src/bullmq-task-client.ts`: typed BullMQ producer client, deterministic enqueue, queue depth, Redis ping, and test queue cleanup helpers.
- `src/errors.ts`: worker runtime error classes, failure classification, and redaction helpers.
- `src/index.ts`: public re-export entrypoint for worker runtime infrastructure.
- `src/outbox-publisher.ts`: durable `queue_outbox` replay into BullMQ through the typed task client.
- `src/outbox-repository.ts`: Postgres repository for claiming, marking, and inspecting queue outbox rows.
- `src/profile-build-handler.ts`: `start_profile_build` worker handler that delegates idempotent skeleton state writes to `ProfileBuildRepository`.
- `src/queue-registry.ts`: queue names, deterministic idempotency keys, BullMQ-safe job ids, and worker naming helpers.
- `src/queue-runtime.test.ts`: Redis/Postgres integration tests for queue payloads, deterministic enqueue, outbox replay, worker run idempotency, profile build handler idempotency, and readiness.
- `src/readiness.ts`: Redis ping and BullMQ queue depth readiness aggregation.
- `src/redis-config.ts`: Redis runtime config loader with repository Docker defaults.
- `src/worker-run-repository.ts`: Postgres `worker_runs` start/finish logging and duplicate-attempt guard.
- `src/worker-runtime.ts`: BullMQ worker factory that parses payloads and wraps handlers in worker run logging.

## Implemented Business Logic

- BullMQ is the runtime transport for PersonaMemory jobs; Redis is not product truth.
- `BullMqTaskClient` parses queue tasks through `@persona-memory/contracts/queue`, builds deterministic job ids, and publishes jobs to BullMQ.
- `QueueOutboxRepository` and `publishPendingOutbox` replay durable `queue_outbox` rows into BullMQ and mark rows `sent`, `failed_retryable`, or `failed_final`.
- `WorkerRunRepository` and `runWithWorkerRunLog` write `worker_runs` lifecycle rows and skip duplicate job attempts by `job_id` + `attempt_number`.
- `createQueueWorker` creates BullMQ workers that parse payloads and use worker run logging before handler execution.
- `handleProfileBuildTask` handles only typed `start_profile_build` tasks and writes run/step/toolcall skeleton state through `ProfileBuildRepository`.
- Readiness reports Redis ping and queue depth for every registered queue.

## Dependencies

- Runtime: `@persona-memory/contracts`, `@persona-memory/db`, `bullmq`, `ioredis`, `pg`, `pino`.
- Runtime services for integration tests: repository-owned Redis and Postgres from Docker Compose.
- Test/dev inherited from the root workspace: TypeScript, Vitest, ESLint, and TypeScript ESLint.

## Consumers

- Current consumers: root `pnpm worker:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/api` command handlers, `apps/worker` domain handlers, source import workflow, profile build workflow, profile extraction, profile merge, persona version save, chat response, and chat transcript import.
