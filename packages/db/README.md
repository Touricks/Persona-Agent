# packages/db

Status: PostgreSQL product truth, Profile/Chat business repositories, and ADR-022 workspace model-call capture/projection.

## Code Files

- `drizzle.config.ts`, `src/schema.ts`, and `src/schema.test.ts`: Drizzle configuration, table declarations, migration parity, purge coverage, and representative constraint checks.
- `scripts/migrate.ts` and `scripts/check.ts`: package migration runner and database verification entrypoint.
- `src/index.ts`: public package exports.
- `src/purge.ts`: workspace-scoped purge table metadata.
- `src/workspace-repository.ts` / `.test.ts`: workspace catalog CRUD, ownership, activity, active-profile summary, and Workspace Home summary reads.
- `src/user-repository.ts` / `.test.ts` and `src/session-repository.ts` / `.test.ts`: user credentials, public user reads, and durable auth sessions.
- `src/source-import-repository.ts` / `.test.ts`: source documents, source speakers, canonical messages, and import-quality persistence.
- `src/role-repository.ts` / `.test.ts`: target/context role registry, speaker-binding drafts and commits, origin provenance, pending source deletion, and raw-pointer clearing.
- `src/profile-build-verification.ts` / `.test.ts`: pure candidate verification, evidence-pointer repair, numeric/frequency claim checks, and no-evidence redaction.
- `src/profile-build-repository.ts` / `.test.ts`: Profile Build runs, steps, workflow tool-call facts, extraction inputs, per-section result state, candidate persistence, merge inputs, Persona version writes, head restore, run lifecycle guards, and source retention cleanup. Provider input/output is not written here.
- `src/profile-preview-repository.ts` / `.test.ts`: target-role preview, active/historical PersonaDocument reads, version timeline, and quote-bearing field sanitization.
- `src/persona-document-write.ts`: shared PersonaDocument/version/profile-block write helpers.
- `src/persona-chat-message-row.ts`: shared Persona Chat message row shape and DTO mapper.
- `src/persona-chat-read-repository.ts` / `.test.ts`: model-facing profile/memory/history reads, including RAG-first lookup with deterministic database fallback.
- `src/persona-chat-trace-repository.ts` / `.test.ts`: Persona Chat sessions, messages, business tool-call facts, reply persistence, and response status.
- `src/chat-session-summary-guard.ts`: session-summary write guards.
- `src/agent-chat-transcript-import-repository.ts` / `.test.ts`: explicit Persona Chat transcript import into sources, bindings, Profile Build runs, and queue outbox rows.
- `src/transfer-repository.ts`: transactional workspace/person transfer analysis and import persistence.
- `src/worker-heartbeat-repository.ts` / `.test.ts`: DB-backed worker heartbeat and queue freshness checks.
- `src/model-call-redaction.ts`: shared `model-call-redaction.v1` recursive redactor for configured secrets, credentials, connection strings, and embedded secret text. Configured secrets embedded in object keys are replaced by deterministic, collision-safe opaque placeholders without retaining a prefix, suffix, or hash. Token-shaped keys fail closed; it preserves only finite numeric known counters below explicit `usage` / `tokenUsage` / `token_usage` paths and numeric `parameters.maxOutputTokens` aliases, while still recursively redacting unknown credentials inside those safe containers.
- `src/workspace-model-call-capture.ts`: API/worker-neutral mapping from terminal provider handoff to redacted ADR-022 metadata and complete logical record, plus the detached capture coordinator.
- `src/workspace-model-call-repository.ts` / `.test.ts`: atomic workspace model-call event/outbox capture, DB-owned stable preimage/materialized-record integrity hashing, idempotency and collision checks, immutable recovery-copy leases, projection scheduling/leases, canonical read metadata, 14-day retention cleanup, and body-free retention aggregates.

## Migrations

- `migrations/0000_persona_memory_v10.sql`: evergreen bootstrap for the current schema. A fresh database may apply this bootstrap and then every historical SQL migration in filename order; mirrored tables, columns, and indexes in later migrations use bootstrap-safe declarations while retaining their data-migration semantics.
- `migrations/0001_workspace_last_activity.sql` through `0014_profile_build_lifecycle_guard.sql`: incremental workspace, role, chat, auth, Profile Build, PersonaDocument, Transfer, message, single-flight, and lifecycle changes.
- `migrations/0015_persona_chat_model_call_refs.sql`: historical pre-cutover table migration; it is not an active model-call read or write path.
- `migrations/0016_workspace_model_call_observability.sql`: ADR-022 workspace model-call metadata, bounded complete-record outbox, projection jobs/state, and retention accumulator tables. There is no legacy backfill.
- `migrations/0017_workspace_model_call_projection_epoch_snapshot.sql`: persisted desired-epoch snapshot time for byte-stable projection retries and retention cutoffs.
- `migrations/meta/_journal.json`: migration journal metadata.

## Implemented Business Logic

- PostgreSQL is product truth for workspaces, roles, sources, canonical messages, Profile Build workflow facts, Persona versions/documents/heads/profile blocks, Persona Chat business facts, queue outbox, worker liveness, auth, and ADR-022 model-call metadata/complete records.
- Workspace ownership is enforced by repository queries and foreign keys; purge metadata covers every workspace-scoped table.
- Profile Build start is workspace single-flight. Run leases, worker heartbeats, and terminal-write guards prevent dead or replayed work from resurrecting a terminal run.
- Profile Build section recording persists section step state and workflow tool-call facts only. Model provider calls cross the shared ADR-022 capture boundary instead of a Profile-specific sink.
- Candidate verification persists evidence, accepted/rejected observations, person evidence indexes, and redacted issues after deterministic scope and quote validation.
- Persona version save writes commits, documents, profile blocks, heads, and head-move audits transactionally; no-delta saves do not create duplicate commits.
- Persona Chat persists sessions/messages/business tool-call facts and response status. Model-facing memory reads resolve active commits and enforce workspace/session/target scope.
- Agent Chat transcript import creates its source, bindings, queued Profile Build run, and queue outbox intent transactionally and is idempotent for the same session/owner role.
- ADR-022 capture stores metadata plus a complete redacted logical record and recovery-copy intent in one transaction. Same-id/same-content replay is idempotent; same-id/different-content is a permanent collision.
- Each model call increments a coalesced per-workspace desired projection epoch. A desired epoch has a fixed snapshot timestamp, so retry bodies and SHA-256 values remain stable.
- A quiet workspace crossing the 14-day boundary receives one idempotently scheduled retention epoch. Canonical publication announces the retention gap before recovery/outbox bodies are deleted.
- Canonical detail readers use database metadata, projection generation/bytes/SHA, and immutable record integrity facts. This package never returns a recovery object or complete outbox body to an API caller.
- Legacy model-call tables remain inert schema history and are neither capture sinks nor canonical read sources.
- `pnpm db:migrate` applies migrations in filename order and records them in `persona_schema_migrations`. The evergreen 0000 bootstrap and the complete historical chain are safe to apply sequentially on a fresh database; rerunning the migration runner applies zero already-journaled files.
- `pnpm db:check` runs schema/migration checks and the repository test suite against isolated PostgreSQL schemas.

## Dependencies

- Runtime: `@persona-memory/contracts`, `drizzle-orm`, `pg`.
- Development/tooling: `drizzle-kit`, `tsx`, `@types/node`, `@types/pg`, TypeScript, Vitest, ESLint.

## Consumers

- `apps/api` consumes auth, workspace, import, role, Profile Build, preview, Persona Chat, transfer, readiness, and canonical model-call read repositories.
- `apps/worker` consumes queue/business repositories, worker heartbeats, and the ADR-022 capture/projection APIs.
- Root commands consume `pnpm db:migrate`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
