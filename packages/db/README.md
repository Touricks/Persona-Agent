# packages/db

Status: v8 Phase 0 DB import, provider evidence, and persona commit foundation
Owner: Backend/Contracts/Data
Last Updated: 2026-06-27

## Purpose

Database package foundation for Drizzle/Postgres persistence. Current behavior
provides the real Postgres runtime, core import migrations, DB-backed source
import repository, queue_outbox schema/repository, evidence/provider trace
schema/repository, Postgres persona commit/read-model repository, and typed
persistence boundaries for workspace, import, identity, evidence, provider
trace, persona commit/read-model, and persona answer modules. Answer repository
implementation remains a later persistence slice.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map, typecheck script, and direct Drizzle/Postgres plus shared contract dependencies. | `@persona-agent/contracts`, `drizzle-orm`, `pg`, `@types/pg` | Workspace package resolution |
| `src/client.ts` | Creates Drizzle/Postgres runtime clients, exposes ping, close, transaction, shared `getDb()`, and `closeDb()` helpers. | `drizzle-orm/node-postgres`, `pg`, schema barrel | API source route, DB integration tests, future worker persistence code |
| `src/index.ts` | Public export barrel and Phase 0 status constant. | `src/client.ts`, `src/migrations.ts`, schema/repository barrels | API source route, tests, future API/worker imports |
| `src/migrations.ts` | Runs idempotent core migrations for workspaces, source documents, canonical timeline messages, import quality reports, queue_outbox rows, identity tables, evidence windows, provider_traces with runtime/parse/audit metadata, evidence refs, observation records, person evidence indexes, and persona commit/read-model tables plus indexes. | `src/client.ts`, Postgres SQL via pool | API source/persona route startup readiness, worker startup, provider/persona tests, DB integration tests |
| `src/repositories.ts` | Public repository barrel. | `src/repositories/index.ts` | Tests, future API/worker persistence code |
| `src/repositories/answer-repository.ts` | Defines AnswerRepository methods for saving PersonaAnswer, AnswerTrace, answer EvidenceGap rows, reading traces, and listing answers by commit. | Answer schema row types | Future API/worker persistence implementations |
| `src/repositories/evidence-repository.ts` | Defines EvidenceRepository methods for windows, provider traces, redacted provider trace summaries, EvidenceRefs, ObservationRecords, PersonEvidenceIndex, and observation listing. | Evidence schema row types | API provider trace routes, worker provider extraction, tests |
| `src/repositories/identity-repository.ts` | Defines IdentityRepository methods for people, speaker bindings, analysis lenses, and correction canonical messages. | Identity schema row types | Future API/worker persistence implementations |
| `src/repositories/import-repository.ts` | Defines ImportRepository methods for saving imported sources, timelines, import quality reports, import queue_outbox entries, and worker-normalized import rows. | Import and queue schema row types | API source route, worker import-normalization dependencies, Postgres import repository, tests |
| `src/repositories/index.ts` | Defines repository names and workspace/import/identity/evidence/persona/answer repository interfaces, and exports the Postgres import, queue_outbox, evidence, and persona repositories. | Workspace schema types, repository files | API source/persona routes, API provider trace route, worker runtime, tests, future persistence implementations |
| `src/repositories/persona-repository.ts` | Defines PersonaRepository methods for atomic commit save, head lookup, commit history, snapshots, PersonaDocument reads, and restore seed loading. | `@persona-agent/contracts` | Postgres persona repository, API persona/answer/audit routes, worker persona job dependencies |
| `src/repositories/persona-row-mappers.ts` | Converts PersonaRepositoryCommit, PersonaSnapshot, PersonaHead, and PersonaDocument contract DTOs to/from persona table rows with stable PersonaDocument row ids. | `@persona-agent/contracts`, persona schema row types | Postgres persona repository, persona commit integration tests |
| `src/repositories/postgres-import-repository.ts` | Implements Postgres-backed source import persistence with explicit transaction boundaries, workspace upsert, idempotent source/timeline/outbox inserts, import quality upsert, worker-normalized row saving, and readback methods. | `pg`, DB runtime, import/queue schema row types | API source route, worker import-normalization jobs, DB import integration tests |
| `src/repositories/postgres-evidence-repository.ts` | Implements Postgres-backed evidence persistence for evidence windows, provider traces, redacted provider trace listing, EvidenceRefs, ObservationRecords, and PersonEvidenceIndex rows. | `pg`, DB runtime, evidence schema row types | API provider trace routes, worker provider extraction jobs, provider trace integration tests |
| `src/repositories/postgres-queue-outbox-repository.ts` | Implements queue_outbox creation, pending listing, publishing claim, sent marking, and retryable/final failure marking through Postgres. | `pg`, DB runtime, queue schema row types, shared queue status contracts | Worker outbox publisher, queue integration tests |
| `src/repositories/postgres-persona-repository.ts` | Implements atomic PersonaRepository commit persistence, workspace upsert, head compatibility checks, commit/snapshot/document inserts, head movement, idempotent commit-hash replay, commit history, document reads, and restore seed loading through Postgres. | `pg`, DB runtime, persona contracts, row mappers | API persona/answer/audit routes, worker persona job dependencies, persona commit integration tests |
| `src/repositories/queue-outbox-repository.ts` | Defines QueueOutboxRepository behavior-level interface and failure input/result types. | `@persona-agent/contracts`, queue schema row types | Worker outbox publisher, tests |
| `src/schema.ts` | Public schema barrel. | `src/schema/index.ts` | Tests, future migrations |
| `src/schema/answers.ts` | Defines Drizzle `persona_answers`, `answer_traces`, and `answer_evidence_gaps` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Answer repository boundary, future migrations |
| `src/schema/evidence.ts` | Defines Drizzle evidence_windows, provider_traces with provider response id, policy version, runtime status, parse status, raw-output audit status, redacted error, and latency metadata, evidence_refs, observation_records, and person_evidence_index tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Postgres evidence repository, provider trace routes, migrations |
| `src/schema/identity.ts` | Defines Drizzle `people`, `speaker_person_bindings`, `analysis_lenses`, and `canonical_correction_messages` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Future identity repository and migrations |
| `src/schema/import.ts` | Defines Drizzle `source_documents`, `canonical_timeline_messages`, and `import_quality_reports` tables plus row types, including stored raw source text for import replay/audit boundaries. | `drizzle-orm`, `drizzle-orm/pg-core` | Postgres import repository, migrations, tests |
| `src/schema/index.ts` | v8 schema barrel. | Workspace, import, queue, identity, evidence, persona, and answer schema files | Tests, migrations, DB runtime |
| `src/schema/persona.ts` | Defines Drizzle `persona_repository_commits`, `persona_snapshots`, `persona_heads`, and `persona_documents` tables plus unique indexes for workspace commit numbers, commit hashes, and commit/person document lookups. | `drizzle-orm`, `drizzle-orm/pg-core` | Postgres persona repository, migrations, tests |
| `src/schema/queue.ts` | Defines Drizzle `queue_outbox` table plus row types for durable job requests, attempts, publish timestamps, and redacted failure fields. | `drizzle-orm`, `drizzle-orm/pg-core` | Postgres import and queue_outbox repositories, migrations, worker dispatcher |
| `src/schema/workspaces.ts` | Defines Drizzle `workspaces` table and row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Tests, future workspace repository |
| `tsconfig.json` | TypeScript project configuration for DB package, including the contracts package project reference. | Root TS config, `packages/contracts` | Root `tsc -b` |

## Update Rule

When database clients, schema files, migrations, dependencies, or consumers
change, update this README in the same change.
