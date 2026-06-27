# apps/worker

Status: v8 Phase 0 shell
Owner: AI/Evidence/Evaluation
Last Updated: 2026-06-27

## Purpose

Worker process shell for v8 background queues. Current behavior lists canonical
queue names, exposes payload schemas, provides a dispatcher abstraction, and
wires import normalization plus evidence window, extraction orchestration,
observation validation, evidence indexing, cross-window aggregation, persona
snapshot build, PersonaDocument build, and answer commit coverage evaluation job
functions. It does not yet connect to BullMQ or start Redis consumers.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines worker package scripts and workspace dependencies. | `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/persona-core` | Root `pnpm dev`, worker startup/typecheck |
| `src/env.ts` | Reads worker database and Redis connection URLs from environment defaults. | Runtime env | Future worker startup |
| `src/index.ts` | Worker executable entry that starts the worker. | `src/worker.ts` | `pnpm --filter @persona-agent/worker start` |
| `src/jobs/cross-window-aggregation.ts` | Runs domain-specific aggregation for core, dialogue, decision, relationship, or topic records using persona-core aggregators. | `@persona-agent/contracts`, `@persona-agent/persona-core` | Worker tests, future queue consumer |
| `src/jobs/evidence-window-build.ts` | Builds EvidenceWindow records from timeline messages, speaker bindings, and queue payload policy version; exposes dependency-injected handler. | `@persona-agent/contracts`, `@persona-agent/persona-core` | `src/worker.ts`, worker tests |
| `src/jobs/evaluation.ts` | Evaluates answer commit coverage by checking PersonaAnswer records against matching AnswerTrace personaCommitId values. | `@persona-agent/contracts` types | Answer evaluation tests, future evaluation queue |
| `src/jobs/import-normalization.ts` | Normalizes import job payloads plus loaded raw source text into SourceDocument, canonical messages, timeline, quality report, and speaker binding candidates; exposes a dependency-injected handler for source loading and persistence. | `@persona-agent/contracts`, `@persona-agent/persona-core` | `src/worker.ts`, import normalization tests, future BullMQ consumer |
| `src/jobs/observation-validation.ts` | Validates CandidateObservation evidence into ObservationRecord/EvidenceRef results through persona-core Critic logic. | `@persona-agent/contracts`, `@persona-agent/persona-core` | Worker tests, future queue consumer |
| `src/jobs/person-evidence-indexing.ts` | Builds PersonEvidenceIndex rows from validated ObservationRecords, EvidenceRefs, and EvidenceWindows. | `@persona-agent/contracts`, `@persona-agent/persona-core` | Worker tests, future queue consumer |
| `src/jobs/persona-document-build.ts` | Loads an explicit commit/snapshot pair, assembles PersonaDocument through persona-core, and saves it through injected persistence. | `@persona-agent/contracts`, `@persona-agent/persona-core` | `src/worker.ts`, worker tests, future queue consumer |
| `src/jobs/persona-snapshot-build.ts` | Loads current head, parent commit, manifests, and snapshot seeds, then creates and saves an atomic PersonaRepositoryCommit result. | `@persona-agent/contracts`, `@persona-agent/persona-core` | `src/worker.ts`, worker tests, future queue consumer |
| `src/jobs/window-extraction-orchestration.ts` | Builds provider JSON-schema requests for selected windows/persons/domains, parses output, and creates provider trace records through explicit dependencies. | `@persona-agent/ai`, `@persona-agent/contracts` | Worker tests, future queue consumer |
| `src/observability/logger.ts` | Configures Pino worker logger and job-scoped child logger helper. | `pino` | Future queue handlers |
| `src/queues.ts` | Exposes registered v8 queue names and payload schemas from shared contracts. | `@persona-agent/contracts` | `src/worker.ts`, tests |
| `src/worker.ts` | Creates dispatcher, registers default queue behavior, wires available import/evidence/persona handlers, and returns explicit dependency errors for queues not yet backed by runtime persistence. | `src/queues.ts`, job modules | `src/index.ts`, tests |
| `tsconfig.json` | TypeScript project configuration for worker compilation. | Root TS config | Root `tsc -b` |

## Update Rule

When worker source files, queue names, handler behavior, runtime dependencies,
or consumers change, update this README in the same change.
