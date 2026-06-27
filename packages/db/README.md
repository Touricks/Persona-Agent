# packages/db

Status: v8 Phase 0 shell
Owner: Backend/Contracts/Data
Last Updated: 2026-06-27

## Purpose

Database package foundation for Drizzle/Postgres persistence. Current behavior
defines workspace, import, identity, evidence, provider trace, persona
commit/read-model, and persona answer persistence boundaries while runtime DB
client wiring remains unavailable until later persistence tasks.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map and typecheck script. | None beyond root install | Workspace package resolution |
| `src/client.ts` | Exposes `getDb()` guard until runtime DB client wiring is implemented. | None | Future API/worker persistence code |
| `src/index.ts` | Public export barrel and Phase 0 status constant. | `src/client.ts`, schema/repository barrels | Future API/worker imports, tests |
| `src/repositories.ts` | Public repository barrel. | `src/repositories/index.ts` | Tests, future API/worker persistence code |
| `src/repositories/answer-repository.ts` | Defines AnswerRepository methods for saving PersonaAnswer, AnswerTrace, answer EvidenceGap rows, reading traces, and listing answers by commit. | Answer schema row types | Future API/worker persistence implementations |
| `src/repositories/evidence-repository.ts` | Defines EvidenceRepository methods for windows, provider traces, EvidenceRefs, ObservationRecords, PersonEvidenceIndex, and observation listing. | Evidence schema row types | Future API/worker persistence implementations |
| `src/repositories/identity-repository.ts` | Defines IdentityRepository methods for people, speaker bindings, analysis lenses, and correction canonical messages. | Identity schema row types | Future API/worker persistence implementations |
| `src/repositories/import-repository.ts` | Defines ImportRepository methods for saving imported sources, timelines, and import quality reports. | Import schema row types | Future API/worker persistence implementations |
| `src/repositories/index.ts` | Defines repository names and workspace/import/identity/evidence/persona/answer repository interfaces. | Workspace schema types, repository files | Tests, future persistence implementations |
| `src/repositories/persona-repository.ts` | Defines PersonaRepository methods for atomic commit save, head lookup, commit history, snapshots, and PersonaDocument reads. | Persona schema row types | Future API/worker persistence implementations |
| `src/schema.ts` | Public schema barrel. | `src/schema/index.ts` | Tests, future migrations |
| `src/schema/answers.ts` | Defines Drizzle `persona_answers`, `answer_traces`, and `answer_evidence_gaps` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Answer repository boundary, future migrations |
| `src/schema/evidence.ts` | Defines Drizzle evidence_windows, provider_traces, evidence_refs, observation_records, and person_evidence_index tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Future evidence repository and migrations |
| `src/schema/identity.ts` | Defines Drizzle `people`, `speaker_person_bindings`, `analysis_lenses`, and `canonical_correction_messages` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Future identity repository and migrations |
| `src/schema/import.ts` | Defines Drizzle `source_documents`, `canonical_timeline_messages`, and `import_quality_reports` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Future import repository and migrations |
| `src/schema/index.ts` | v8 schema barrel. | Workspace, import, identity, evidence, persona, and answer schema files | Tests, future migrations |
| `src/schema/persona.ts` | Defines Drizzle `persona_repository_commits`, `persona_snapshots`, `persona_heads`, and `persona_documents` tables plus row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Persona repository boundary, future migrations |
| `src/schema/workspaces.ts` | Defines Drizzle `workspaces` table and row types. | `drizzle-orm`, `drizzle-orm/pg-core` | Tests, future workspace repository |
| `tsconfig.json` | TypeScript project configuration for DB package. | Root TS config | Root `tsc -b` |

## Update Rule

When database clients, schema files, migrations, dependencies, or consumers
change, update this README in the same change.
