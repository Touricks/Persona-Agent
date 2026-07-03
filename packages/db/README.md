# packages/db

Status: Chat module Phase 3 trace strategy metadata and history read repositories.

## Code Files

- `drizzle.config.ts`: Drizzle Kit configuration for schema generation.
- `migrations/0000_persona_memory_v10.sql`: initial PostgreSQL migration for PersonaMemory v10 product truth tables, comments, indexes, constraints, and foreign keys.
- `migrations/0001_workspace_last_activity.sql`: idempotent migration that backfills and enforces `workspaces.last_activity_at`.
- `migrations/0002_role_registry_binding_clarification.sql`: additive role-registry migration for `workspace_roles.note` and speaker-binding action compatibility.
- `migrations/0003_persona_chat_trace_agent_fields.sql`: additive Persona Chat trace migration for strategy, fallback reason, rounds, and stop reason.
- `migrations/meta/_journal.json`: Drizzle migration journal metadata for SQL migrations.
- `scripts/migrate.ts`: SQL migration runner for local/dev Postgres using `DATABASE_URL` or the repository Docker default.
- `scripts/check.ts`: schema/migration parity check for the initial migration.
- `src/schema.ts`: Drizzle table schema inventory, Persona Chat trace strategy metadata fields, and canonical table-name list.
- `src/purge.ts`: workspace purge coverage metadata for workspace-scoped product tables.
- `src/schema.test.ts`: migration parity, purge coverage, local Postgres migration, comment, index, and representative constraint tests.
- `src/workspace-repository.ts`: pg-backed repository for workspace catalog create/list/get/update/activity-touch/single-delete/bulk-delete behavior, catalog active profile commit summaries, and Workspace Home module summary reads.
- `src/workspace-repository.test.ts`: isolated-schema repository tests for catalog active profile commit summaries plus empty and populated Workspace Home summaries from persisted product tables.
- `src/source-import-repository.ts`: pg-backed repository for source document metadata, source speakers, canonical messages, and import quality reports.
- `src/source-import-repository.test.ts`: isolated-schema repository integration tests for transactional source import row persistence.
- `src/role-repository.ts`: pg-backed repository for target/context workspace role creation/list/update, imported source binding summaries, full-source speaker binding confirmation, pending source deletion, and raw artifact pointer clearing.
- `src/role-repository.test.ts`: isolated-schema repository tests for role note CRUD, target/context registry filtering, source binding summaries, five-decision binding actions, pending source deletion, and raw artifact pointer clearing.
- `src/profile-build-repository.ts`: pg-backed repository for Profile Build run creation, readiness validation, queue outbox intent, worker skeleton state, extraction input preparation, provider trace/step/toolcall recording, backend-owned candidate verification, deterministic merge input reads, merge/no-delta/final-trace summaries, PersonaDocument version save transactions, restore head movement, and discard-after-merge source retention cleanup.
- `src/profile-build-repository.test.ts`: isolated-schema tests for queued run creation, readiness rejection, outbox rows, idempotent worker skeleton rows, extraction trace behavior, candidate verifier acceptance/rejection/dedupe rules, merge markers, changed version save, duplicate no-delta save, invalid-role rollback, restore without new commits, and retention cleanup without deleting PersonaDocuments.
- `src/profile-preview-repository.ts`: read-only repository for Profile Preview target selector rows, active/historical commit metadata, version timeline rows, sanitized PersonaDocument domains, and relationship counterpart display names.
- `src/profile-preview-repository.test.ts`: isolated-schema tests for active preview reads, target-only ownership, no-document empty states, active/historical version timeline reads, historical commit reads, and raw-source-field suppression.
- `src/persona-chat-read-repository.ts`: pg-backed repository for Persona Chat profile and history read tools that list workspace roles; retrieve role, relationship, and topic string profile blocks with stable `blockId` metadata; and read older session-scoped chat history as deterministic `[HistoryBlock]` strings.
- `src/persona-chat-read-repository.test.ts`: isolated-schema tests for string role blocks, active-head profile block lookup, explicit commit override, relationship memory lookup, topic memory search, missing-block errors, 25-message history pagination, cross-scope history rejection, and read-only row-count invariance.
- `src/persona-chat-trace-repository.ts`: pg-backed repository for Persona Chat agent/session creation, session list/detail reads, immutable message list reads, atomic user-message plus `chat-response` outbox persistence, response-status reads, complete user/persona message persistence, existing-user-message persona reply persistence, tool call trace rows, saved chat traces with strategy/fallback/round metadata, and duplicate reply idempotency.
- `src/persona-chat-trace-repository.test.ts`: isolated-schema tests for session detail and message list reads, user-message plus outbox persistence, no long-term memory mutation from ordinary chat, response-status derivation, complete chat turn persistence with strategy metadata, worker reply idempotency for existing user messages, and rollback when reply status tool output is missing or mismatched.
- `src/agent-chat-transcript-import-repository.ts`: pg-backed repository for explicit Persona Chat transcript import into source, binding, import quality, profile build, queue outbox rows, and idempotent duplicate-session import reads.
- `src/agent-chat-transcript-import-repository.test.ts`: isolated-schema tests for user-owned chat transcript import, duplicate-session idempotency, and rejection of simulated target profile updates.
- `src/trace-console-repository.ts`: read-only repository for workspace trace overview, run-scoped Profile Build trace detail, candidate observation detail, version/head movement detail, Persona Chat session trace detail, and message-scoped Persona Chat trace detail.
- `src/trace-console-repository.test.ts`: isolated-schema tests for read-only Trace Console overview/detail responses, run-scoped Profile Build version/head reads, message-scoped Persona Chat trace reads, reply-status audit, and not-found errors.
- `src/index.ts`: public re-export entrypoint.

## Implemented Business Logic

- PostgreSQL is the durable product truth foundation for workspaces, roles, sources, canonical messages, profile build traces, provider traces, internal evidence tables, persona versions/documents/heads/profile blocks, agents, chat sessions/messages/tool calls/traces, workflow tool calls, trace issues, queue outbox, worker runs, and proactive-message future tables.
- `pnpm db:migrate` applies SQL migrations through the package-local runner and records applied files in `persona_schema_migrations`.
- `pnpm db:check` verifies Drizzle schema table names stay in parity with the initial migration and runs DB foundation, source import repository, role repository, profile build repository, Persona Chat read repository, Persona Chat trace repository, Agent Chat transcript import repository, and Trace Console repository tests.
- Workspace purge coverage metadata lists every workspace-scoped table except the `workspaces` purge root.
- The migration preserves key v10 boundaries: restore moves heads through audit rows, only `conversation_profile_merge` can create persona commits, `queue_outbox` is durable queue handoff, and Redis/BullMQ is not product truth.
- `WorkspaceRepository` owns workspace catalog rows, active profile commit summary reads from `persona_heads`, Workspace Home summary module counts/statuses/next actions/activity, last-activity touch, and single or bulk workspace deletion through the `workspaces` cascade root.
- `SourceImportRepository` persists source document, source speaker, canonical conversation message, and import quality report rows in one transaction.
- Source import persistence validates workspace existence before insert and maps durable rows through the contracts package schemas.
- `RoleRepository` manages `workspace_roles` and `speaker_role_bindings`, including target/context Role Registry rows with notes, imported source binding summaries, full-source speaker decisions, pending source deletion, and raw artifact pointer clearing.
- Speaker binding requires exactly one decision for every source speaker, supports `bind_existing_target`, `create_new_target`, `bind_existing_context`, `create_new_context`, and `other`, and keeps `other` rows detached from `workspace_roles`.
- `ProfileBuildRepository` validates source documents, extractable canonical message availability, confirmed speaker bindings, and role classes before creating queued build runs.
- Profile Build start rejects source documents whose retention lifecycle is `discarded` or whose canonical message text is no longer extractable, preventing no-delta rebuilds from already-cleaned source history.
- Profile build start writes `profile_build_runs`, initial `profile_build_steps`, and pending `queue_outbox` intent in one transaction.
- Worker skeleton start marks runs `running` and upserts deterministic `profile_build_steps` plus `workflow_tool_calls` rows without writing provider traces or profile memory.
- Extraction preparation reads running build runs, selected canonical messages, speaker bindings, and target role context for the provider-backed extraction tool.
- Extraction trace recording writes `provider_traces`, the `extract_profile_patch` step, and the matching workflow toolcall without writing `evidence_refs`, `observation_records`, `persona_documents`, `persona_version_commits`, or `persona_heads`.
- Candidate verification maps parsed provider candidates into backend-owned read rows: validated quotes write `evidence_refs`, accepted or rejected candidate observations write deterministic `observation_records`, accepted observations write `person_evidence_index`, and warnings/rejections write `trace_issues`.
- Candidate verification enforces build-scope message ownership, quote matching, confirmed source-speaker bindings, target-only profile ownership, relationship-only context counterparts, `other` exclusion, numeric/frequency claim rejection unless evidence-backed, duplicate dedupe, and backend-generated rejection reasons.
- Candidate verification resolves evidence message references through the source-qualified id scheme (`src{N}:{sourceMessageId}` via contracts `buildExtractionSourceIndexMap`/`qualifiedExtractionMessageId`) shared with the worker extraction input, keeping multi-source builds resolvable while bare colliding ids stay conservatively rejected (see `docs/logs/issues/multisource_evidence_id_collision/`).
- Profile Build trace detail can read durable accepted/rejected candidate summaries from `observation_records`, `evidence_refs`, `person_evidence_index`, and `trace_issues`.
- Profile Build orchestration helpers read individual step state for idempotent worker skips, provide merge input from accepted observations plus the previous active PersonaDocument, mark merge summaries succeeded, complete no-delta runs without commits, and finalize write_trace summaries.
- Persona version save validates target-role ownership, hashes PersonaDocument content, creates commit/document/profile block/head/audit rows in one transaction for changed documents, and completes duplicate document hashes as `completed_no_delta` without creating a new commit.
- Restore moves `persona_heads.active_commit_id` back to an existing target-role commit and appends a `persona_head_move_audits` restore row without inserting `persona_version_commits`, `persona_documents`, or `persona_profile_blocks`.
- Retention cleanup runs only after successful profile build completion, marks discard-after-merge sources `discarded`, clears raw storage pointers, redacts canonical message text, and preserves PersonaDocument/version history.
- `ProfilePreviewRepository` reads target roles, active heads, commit metadata, active/historical version timeline rows, PersonaDocuments, and relationship counterpart role names without mutating workflow or version state.
- Profile Preview sanitizes quote-bearing optional PersonaDocument fields such as fact `sourceSummary` and pattern `examples` before returning dashboard data.
- Profile Preview supports explicit historical commit reads while defaulting to the active target head, and flags the active and selected version independently for restore-safe UI flows.
- Profile Preview never treats context or other roles as PersonaDocument owners; only target roles are listed as selectable owners.
- Trace Console Profile Build detail filters PersonaVersionCommits and head movement audits by the selected `profileBuildRunId` through persisted `profile_change_summary` metadata instead of returning all history for the target role.
- Trace Console overview normalizes durable worker run statuses such as `started`, `retryable_failed`, and `final_failed` into the public read-model statuses `running`, `failed_retryable`, and `failed_final`.
- Trace Console Persona Chat message detail filters messages to the selected user message and the associated `persona_agent` reply linked by the persisted chat trace, so multi-turn sessions do not make one message trace ambiguous.
- `PersonaChatReadRepository` returns model-facing string wrappers for role registry, profile block, and history block reads; resolves active commits through `persona_heads`; validates explicit commit scope; reads from `persona_profile_blocks`; and does not query `persona_documents`.
- Authoritative ordering for `persona_chat_tool_calls` is the trace's `tool_call_trace_ids` jsonb array (join with `WITH ORDINALITY`); `created_at` timestamps can tie within one reply, so manual queries ordered by `created_at` must not be used to reason about call order.
- `PersonaChatReadRepository` includes stable `blockId` metadata in returned ProfileBlock strings so chat traces can persist actual profile block references while still avoiding raw DB-row JSON.
- `PersonaChatReadRepository.getChatHistoryBlock` validates workspace/session scope, treats `beforeMessageId` as an exclusive boundary after the direct injected window, returns older messages newest-first with cursor pagination, rejects cross-session or cross-workspace cursors as `CHAT_HISTORY_SCOPE_VIOLATION`, and does not write chat/session/tool/trace rows.
- `PersonaChatTraceRepository` creates/reuses Persona Agent rows for target roles, creates chat sessions, lists sessions, reads session detail with target/commit metadata, lists immutable messages, and records complete chat turns atomically across messages, tool calls, traces, and reply-status-bearing persona messages.
- Persona Chat traces persist optional agent-run metadata: `strategy`, `fallbackReason`, `rounds`, and `stopReason`, enabling LangChain runtime evidence without introducing a checkpointer as product truth.
- Persona Chat user-message send persistence writes one `persona_chat_messages(sender='user')` row and one pending `queue_outbox(chat-response/generate_persona_chat_reply)` row in the same transaction with deterministic `chat:{sessionId}:{userMessageId}` idempotency key semantics.
- Persona Chat worker reply persistence locks the existing user message, returns an existing completed reply on duplicate delivery, and otherwise writes one `persona_agent` message, tool calls, and chat trace in one transaction.
- Persona Chat response status is derived from durable Postgres rows: pending from user message/outbox state, completed from saved trace/persona reply rows, and failed from final outbox failure evidence.
- Ordinary Persona Chat user-message sends do not write `persona_documents`, `persona_version_commits`, `persona_heads`, `persona_profile_blocks`, source rows, or canonical conversation messages.
- Chat turn persistence rejects and rolls back when `assess_persona_reply_status` is missing or its output status does not match the saved reply status.
- `AgentChatTranscriptImportRepository` converts explicit Persona Chat imports into `agent_chat_transcript` source documents, source speakers, canonical transcript messages, import quality reports, confirmed speaker bindings, queued profile build runs, and pending profile-build outbox rows in one transaction.
- Repeated Agent Chat transcript import for the same session and owner role returns the existing source/profile-build result instead of silently creating duplicate product-truth rows.
- Agent Chat transcript import targets only the allowed user-owned role, uses the Persona Agent target role as context, rejects attempts to update the simulated target profile, and does not write PersonaDocument, PersonaVersionCommit, PersonaHead, or profile block rows.

## Dependencies

- Runtime: `@persona-memory/contracts`, `drizzle-orm`, `pg`.
- Root development/tooling: `drizzle-kit`, `tsx`, `@types/node`, `@types/pg`, TypeScript, Vitest, ESLint.

## Consumers

- Current consumers: root `pnpm db:migrate`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Current consumers: `apps/api` source import, role binding, profile build, profile preview, and Agent Chat transcript import services; `apps/worker` profile build and Agent Chat transcript import handlers; API and worker integration tests.
- Future consumers: queue/outbox runtime, profile build workflow, Persona Chat orchestration, and trace/read-model APIs.
