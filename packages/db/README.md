# packages/db

Status: v8 Phase 0 DB import foundation
Owner: Backend/Contracts/Data
Last Updated: 2026-06-27

## Purpose

Database package foundation for Drizzle/Postgres persistence. Current behavior
provides the real Postgres runtime, core import migrations, DB-backed source
import repository, queue outbox schema, and typed persistence boundaries for
workspace, import, identity, evidence, provider trace, persona
commit/read-model, and persona answer modules. Non-import repositories remain
interface contracts until their implementation slices.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map, typecheck script, and direct Drizzle/Postgres dependencies. | `drizzle-orm`, `pg`, `@types/pg` | Workspace package resolution |
| `src/client.ts` | Creates Drizzle/Postgres runtime clients, exposes ping, close, transaction, shared `getDb()`, and `closeDb()` helpers. | `drizzle-orm/node-postgres`, `pg`, schema barrel | API source route, DB integration tests, future worker persistence code |
| `src/index.ts` | Public export barrel and Phase 0 status constant. | `src/client.ts`, `src/migrations.ts`, schema/repository barrels | API source route, tests, future API/worker imports |
| `src/migrations.ts` | Runs idempotent core import migrations for workspaces, source documents, canonical timeline messages, import quality reports, and queue outbox rows. | `src/client.ts`, Postgres SQL via pool | API source route startup readiness, DB integration tests |
| `src/repositories.ts` | Public repository barrel. | `src/repositories/index.ts` | Tests, future API/worker persistence code |
| `src/repositories/answer-repository.ts` | Defines AnswerRepository methods for saving PersonaAnswer, AnswerTrace, answer EvidenceGap rows, reading traces, and listing answers by commit. | Answer schema row types | Future API/worker persistence implementations |
| `src/repositories/evidence-repository.ts` | Defines EvidenceRepository methods for windows, provider traces, EvidenceRefs, ObservationRecords, PersonEvidenceIndex, and observation listing. | Evidence schema row types | Future API/worker persistence implementations |
| `src/repositories/identity-repository.ts` | Defines IdentityRepository methods for people, speaker bindings, analysis lenses, and correction canonical messages. | Identity schema row types | Future API/worker persistence implementations |
| `src/repositories/import-repository.ts` | Defines ImportRepository methods for saving imported sources, timelines, import quality reports, and import queue outbox entries. | Import and queue schema row types | API source route, Postgres import repository, tests |
| `src/repositories/index.ts` | Defines repository names and workspace/import/identity/evidence/persona/answer repository interfaces, and exports the Postgres import repository. | Workspace schema types, repository files | API source route, tests, future persistence implementations |
| `src/repositories/persona-repository.ts` | Defines PersonaRepository methods for atomic commit save, head lookup, commit history, snapshots, and PersonaDocument reads. | Persona schema row types | Future API/worker persistence implementations |
| `src/repositories/postgres-import-repository.ts` | Implements Postgres-backed source import persistence with explicit transaction boundaries, workspace upsert, idempotent source/timeline/outbox inserts, import quality upsert, and readback methods. | `pg`, DB runtime, import/queue schema row types | API source route, DB import integration tests |
| `src/schema.ts` | Public schema barrel. | `src/schema/index.ts` | Tests, future migrations |
| `src/schema/answers.ts` | Defines Drizzle `persona_answers`, `answer_traces`, and `answer_evidence_gaps` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Answer repository boundary, future migrations |
| `src/schema/evidence.ts` | Defines Drizzle evidence_windows, provider_traces, evidence_refs, observation_records, and person_evidence_index tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Future evidence repository and migrations |
| `src/schema/identity.ts` | Defines Drizzle `people`, `speaker_person_bindings`, `analysis_lenses`, and `canonical_correction_messages` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Future identity repository and migrations |
| `src/schema/import.ts` | Defines Drizzle `source_documents`, `canonical_timeline_messages`, and `import_quality_reports` tables plus row types, including stored raw source text for import replay/audit boundaries. | `drizzle-orm`, `drizzle-orm/pg-core` | Postgres import repository, migrations, tests |
| `src/schema/index.ts` | v8 schema barrel. | Workspace, import, queue, identity, evidence, persona, and answer schema files | Tests, migrations, DB runtime |
| `src/schema/persona.ts` | Defines Drizzle `persona_repository_commits`, `persona_snapshots`, `persona_heads`, and `persona_documents` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Persona repository boundary, future migrations |
| `src/schema/queue.ts` | Defines Drizzle `queue_outbox` table plus row types for durable job requests. | `drizzle-orm`, `drizzle-orm/pg-core` | Postgres import repository, migrations, future worker dispatcher |
| `src/schema/workspaces.ts` | Defines Drizzle `workspaces` table and row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Tests, future workspace repository |
| `tsconfig.json` | TypeScript project configuration for DB package. | Root TS config | Root `tsc -b` |

## Update Rule

When database clients, schema files, migrations, dependencies, or consumers
change, update this README in the same change.
