# apps/worker

Status: v8 Phase 0 queue, provider extraction runtime, local trace hooks, and project workspace diagnostics
Owner: AI/Evidence/Evaluation
Last Updated: 2026-06-28

## Purpose

Worker process for v8 background queues. Current behavior connects to
Redis/BullMQ, runs queue consumers and QueueEvents, publishes durable
queue_outbox rows, classifies retry/final failures, runs provider-backed window
extraction in the worker process, persists provider traces through Postgres,
enqueues observation-validation only after trace persistence succeeds, consumes
observation-validation jobs by ProviderTrace id, writes validated
ObservationRecord/EvidenceRef/PersonEvidenceIndex rows, shuts down workers and
queues in order, and persists import-normalization side effects through Postgres
repositories. Persona snapshot jobs now produce commit-scoped PersonaDocuments
for repository-backed atomic finalization, and PersonaDocument jobs read
persisted commit-pinned documents by selector.
When enabled through local trace env, provider-backed worker calls also write
developer-only `.persona/trace` JSONL records without replacing persisted
ProviderTrace rows. The worker reads the local `.person/` project workspace
configuration and logs readiness diagnostics at startup without changing queue,
provider, or persistence behavior.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines worker package scripts, including `dev:local`, and workspace dependencies for BullMQ, DB access, local trace queue-backed jobs, and project workspace diagnostics. | `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/local-trace`, `@persona-agent/local-workspace`, `@persona-agent/persona-core`, `bullmq` | Root `pnpm dev`, root `pnpm dev:local`, worker startup/typecheck |
| `src/env.ts` | Reads worker database, Redis, TEXT provider connection values, local trace config, and project workspace config from `.env.local`/environment defaults. | Runtime env, `@persona-agent/local-trace`, `@persona-agent/local-workspace` | Worker startup |
| `src/index.ts` | Worker executable entry that starts the runtime and handles SIGINT/SIGTERM graceful shutdown. | `src/worker.ts` | `pnpm --filter @persona-agent/worker start` |
| `src/jobs/cross-window-aggregation.ts` | Runs domain-specific aggregation for core, dialogue, decision, relationship, or topic records using persona-core aggregators. | `@persona-agent/contracts`, `@persona-agent/persona-core` | Worker tests, future queue consumer |
| `src/jobs/evidence-window-build.ts` | Builds EvidenceWindow records from timeline messages, speaker bindings, and queue payload policy version; exposes dependency-injected handler. | `@persona-agent/contracts`, `@persona-agent/persona-core` | `src/worker.ts`, worker tests |
| `src/jobs/evaluation.ts` | Evaluates answer commit coverage by checking PersonaAnswer records against matching AnswerTrace personaCommitId values. | `@persona-agent/contracts` types | Answer evaluation tests, future evaluation queue |
| `src/jobs/import-normalization.ts` | Normalizes import job payloads plus loaded raw source text into SourceDocument, canonical messages, timeline, quality report, and speaker binding candidates; exposes repository-backed dependencies for loading source text and saving durable rows idempotently. | `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/persona-core` | `src/worker.ts`, import normalization queue tests, BullMQ consumer |
| `src/jobs/observation-validation.ts` | Consumes observation-validation payloads, loads persisted ProviderTrace/EvidenceWindow/timeline rows, extracts schema-valid CandidateObservation groups by ProviderTrace id, validates quotes through persona-core, and writes ObservationRecord/EvidenceRef/PersonEvidenceIndex rows. | `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/persona-core` | `src/worker.ts`, provider observation integration tests, future aggregation queues |
| `src/jobs/person-evidence-indexing.ts` | Builds PersonEvidenceIndex rows from validated ObservationRecords, EvidenceRefs, and EvidenceWindows. | `@persona-agent/contracts`, `@persona-agent/persona-core` | Worker tests, future queue consumer |
| `src/jobs/persona-document-build.ts` | Loads an already persisted PersonaDocument by workspace/person/commit selector and returns it for commit-pinned read-model jobs. | `@persona-agent/contracts` | `src/worker.ts`, worker tests, future queue consumer |
| `src/jobs/persona-snapshot-build.ts` | Loads current head, parent commit, manifests, and snapshot seeds, then creates commit, snapshots, documents, and head data for atomic PersonaRepository finalization. | `@persona-agent/contracts`, `@persona-agent/persona-core` | `src/worker.ts`, worker tests, future queue consumer |
| `src/jobs/window-extraction-orchestration.ts` | Loads persisted evidence windows and analysis lenses, builds provider JSON-schema requests, classifies provider failures, parses/rejects output against strict schemas and window membership, persists provider traces, writes enabled local model-call trace records, and enqueues observation-validation after successful trace persistence. | `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/local-trace`, `@persona-agent/provider-surface` | `src/worker.ts`, provider extraction/local trace integration tests, BullMQ consumer |
| `src/observability/logger.ts` | Configures Pino worker logger and job-scoped child logger helper. | `pino` | Future queue handlers |
| `src/queues.ts` | Exposes registered v8 queue names and payload schemas from shared contracts. | `@persona-agent/contracts` | `src/worker.ts`, tests |
| `src/runtime/errors.ts` | Re-exports queue runtime error types for worker runtime consumers. | `src/runtime/retry-classification.ts` | Runtime tests, future job modules |
| `src/runtime/job-wrapper.ts` | Wraps BullMQ processors with payload validation and retry/final error classification. | `bullmq`, `@persona-agent/contracts`, local retry classification | Worker registry, retry/final behavior tests |
| `src/runtime/outbox-publisher.ts` | Publishes pending queue_outbox rows to real BullMQ queues, validates payloads, marks sent/retryable/final outcomes, and preserves deterministic job ids. | `@persona-agent/contracts`, `@persona-agent/db`, local queue registry/retry classification | Outbox publish job handler, integration tests |
| `src/runtime/queue-events.ts` | Creates QueueEvents for registered queue names with optional test prefixing and close lifecycle. | `bullmq`, `@persona-agent/contracts` | Worker runtime, queue event tests |
| `src/runtime/queue-registry.ts` | Lazily creates registered BullMQ Queue producers, applies queue-specific default options, enqueues validated payloads, reports queue health, and closes created queues. | `bullmq`, `@persona-agent/contracts` | Outbox publisher, readiness, integration tests |
| `src/runtime/readiness.ts` | Builds redacted Redis/queue readiness reports without exposing secrets. | `@persona-agent/contracts`, local Redis ping/queue registry | API ready route, worker readiness tests |
| `src/runtime/redis.ts` | Converts Redis URLs into BullMQ options and performs TCP Redis PING checks. | Node `net`, `bullmq`, `@persona-agent/contracts` | Worker startup, queue registry, API readiness helpers, tests |
| `src/runtime/retry-classification.ts` | Defines queue runtime errors and maps validation, persistence, provider, queue publish, and dependency failures to retry/final behavior. | `@persona-agent/contracts`, `zod` | Job wrapper, outbox publisher, tests |
| `src/runtime/shutdown.ts` | Closes workers, QueueEvents, queues, Redis connections, and DB pools in explicit order. | Runtime registry interfaces, DB/Redis close hooks | Worker process, shutdown tests |
| `src/runtime/worker-registry.ts` | Registers BullMQ Workers for available handlers, validates payloads through the job wrapper, exposes snapshots, and closes workers. | `bullmq`, `@persona-agent/contracts`, local job wrapper | Worker startup, queue integration tests |
| `src/worker.ts` | Creates DB/runtime dependencies, runs migrations, builds import/outbox/evidence repositories, creates the configured Responses provider and local trace writer, logs project workspace readiness, wires BullMQ queues/events/workers, registers import-normalization/outbox-publish/window-extraction/observation-validation handlers, and returns runtime shutdown controls. | `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/local-trace`, `@persona-agent/local-workspace`, runtime modules, job modules | `src/index.ts`, tests |
| `tsconfig.json` | TypeScript project configuration for worker compilation, including DB, local trace, and local workspace package project references. | Root TS config, `packages/db`, `packages/local-trace`, `packages/local-workspace` | Root `tsc -b` |

## Update Rule

When worker source files, queue names, handler behavior, runtime dependencies,
or consumers change, update this README in the same change.
