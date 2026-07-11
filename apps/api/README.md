# apps/api

Status: UI Migration Phase 4 Profile Preview version and restore API.

## Code Files

- `src/agent-chat-transcript-import-service.ts`: Agent Chat transcript import orchestration over `AgentChatTranscriptImportRepository`.
- `src/api.test.ts`: Fastify injection tests for system routes, Zod validation errors, redaction, OpenAPI export, workspace catalog/home summary, source import, role registry, speaker binding, profile build (incl. task 086 `503 WORKER_UNAVAILABLE` health gate on a stale heartbeat and the inline reconcile that expires a stale queued run + `failed_final` outbox to unblock a fresh start), profile preview read/restore, trace candidate detail, Agent Chat transcript import routes, and auth register/login/logout/session and workspace-ownership routes. Both fixtures seed a fresh `worker_heartbeats` row so POST starts clear the health gate (data prep — the worker is outside the API test boundary).
- `src/app.ts`: Fastify app factory that registers `@fastify/cookie`, error handling, system routes, auth routes, workspace/source routes, role/binding routes, profile build routes, Agent Chat import routes, and OpenAPI export without binding a port.
- `src/auth-service.ts`: `AuthService` for register/login/logout/session — Argon2 password hashing (`@node-rs/argon2`), durable `sessions` rows keyed by a random session id, and a `jose`-signed compact JWT cookie (`pm_session`) carrying `{sub: userId, sid: sessionId, exp}`.
- `src/auth-guard.ts`: `resolveAuthenticatedUserId` (session cookie via `AuthService`, or an `Authorization: Bearer` token matching `EVAL_HARNESS_SERVICE_TOKEN` for machine clients) and `requireWorkspaceOwnedByUser` (shared per-route ownership assertion), used by every route file that resolves a `:workspaceId` param.
- `src/routes/auth.ts`: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`.
- `src/errors.ts`: typed API error classes, validation mapping, redaction, and Fastify error handler registration.
- `src/index.ts`: public re-export entrypoint for API foundation modules.
- `src/openapi.ts`: OpenAPI 3.1 document builder from route metadata.
- `src/persona-chat-service.ts`: Persona Chat orchestration for target-ready session start, session list/detail reads, message list reads, user-message send command, and response-status reads over `PersonaChatTraceRepository`.
- `src/profile-build-service.ts`: profile build orchestration over `ProfileBuildRepository`. Task 086: `startProfileBuild` opens with an inline reconcile (`expireStalledProfileBuildRuns`) so a zombie run left by a dead worker is expired and its single-flight lock released, then a worker-liveness health gate (`WorkerHeartbeatRepository.isWorkerQueueHealthy` for the `profile-build` queue) that answers `503 WORKER_UNAVAILABLE` when no fresh heartbeat is present, before the original queued-run flow. Caller-injected `queuedTimeoutMs`/`heartbeatFreshnessMs`.
- `src/profile-build-run-sweeper.ts`: `startProfileBuildRunSweeper(...)` — resident API-process watchdog that runs one reconcile immediately then on `intervalMs`, with a reentrancy guard and per-expired-run structured logging (`event: "profile_build_run_expired"`); DB errors are caught and logged without tearing down the interval. Returns a `stop()` handle.
- `src/profile-preview-service.ts`: Profile Preview read orchestration over `ProfilePreviewRepository` and restore-head orchestration over `ProfileBuildRepository`. B6b: when the previewed commit is tied to a build run (`activeCommit.lastProfileBuildRunId`), `getProfilePreview` additively enriches the response with that run's `sectionStatuses` + `noEvidenceReasons` via `ProfileBuildRepository.getProfileBuildSectionStatusView` (read-only; absent for untied commits or runs without per-section outcomes).
- `src/role-binding-service.ts`: role registry, per-speaker binding draft saves, draft-based speaker binding commit, pending source deletion, and raw artifact discard orchestration over `RoleRepository`.
- `src/routes/agent-chat-imports.ts`: Agent Chat transcript import route for explicit user-owned memory update starts.
- `src/routes/persona-chat.ts`: Persona Chat session list, session creation, session detail, message list, user-message send, and response-status routes.
- `src/routes/profile-builds.ts`: profile build start route for queued workflow skeleton runs.
- `src/routes/profile-preview.ts`: Profile Preview routes for active or requested PersonaDocument dashboard reads and restore-head commands.
- `src/routes/roles.ts`: workspace role create/list/update routes plus source binding summary, source speaker list, binding confirmation, and pending source deletion routes.
- `src/routes/system.ts`: dependency-neutral health and readiness routes.
- `src/routes/trace-console.ts`: GET-only Trace Console routes for workspace overview, profile build detail, Persona Chat session detail, and Persona Chat message detail, plus (087-A) `GET .../trace/chat/:sessionId/:userMessageId/model-calls` (provider model-call reference rows) and `GET .../model-calls/:modelCallId` (one row + its lazily-loaded ArtifactStore payload).
- `src/routes/transfer.ts`: the four Transfer routes (ADR-020): `GET /api/workspaces/:workspaceId/transfer/export` (pure JSON package, `?roleId=` switches workspace/person kind), `POST /api/workspaces/import` (user-guard only, mirrors `POST /api/workspaces`), `POST .../transfer/import-plan` (read-only analysis), and `POST .../transfer/import` (execute; catches `TransferImportReplanError` to answer 409 with the fresh plan beside the error envelope). Both import routes set the 20MB route-level `bodyLimit` (`transferImportBodyLimitBytes`).
- `src/transfer-service.ts`: Transfer orchestration over `TransferRepository`: export package assembly (role catalog with sticky-origin fallback, per-document hashes, package hash, prefill-only `workspaceName`), and the fixed §3.1 verification sequence for every import (JSON parse → `personaSchemaVersion` compare → strict zod → kind check → package internal consistency → per-document hashes against the ORIGINAL package ids → package hash) before any remapping/write; maps repository errors to the six typed codes and converts decision-set mismatches (incl. upgrade concurrency, re-analyzed) into `TransferImportReplanError`. `embeddingConfigured` (from `resolvePersonaRagEnv`) decides outbox insertion and the `embeddingIndexing` response value — missing EMBEDDING config degrades, never blocks.
- `src/routes/workspaces.ts`: workspace catalog, Workspace Home summary, single delete, bulk delete, and workspace source import routes with Zod body and path-param parsing, each requiring authentication and (for `:workspaceId` routes) ownership.
- `src/runtime-services.ts`: runtime dependency factory for loading `.env.local`, creating pg-backed user/session/workspace/source/role/profile-build/profile-preview/persona-chat/agent-chat-import/trace/persona-chat-model-call/worker-heartbeat repositories (087-A injects `PersonaChatModelCallRepository` + the `ArtifactStore` into `TraceConsoleService` for the model-call read path), constructing `AuthService` from `AUTH_SESSION_JWT_SECRET`, reading `EVAL_HARNESS_SERVICE_TOKEN`, injecting runtime services, and selecting the configured `ArtifactStore` via `resolveArtifactStoreDriver` (`ARTIFACT_STORE_DRIVER`). Task 086: resolves the profile build lifecycle-guard timings (`PROFILE_BUILD_QUEUED_TIMEOUT_MS`=120000, `PROFILE_BUILD_SWEEP_INTERVAL_MS`=30000, `WORKER_HEALTH_FRESHNESS_MS`=45000; invalid values throw), injects them plus `WorkerHeartbeatRepository` into `ProfileBuildService`, starts the `profile-build-run-sweeper` (stopped in `close()` before the pool ends), and adds `postgres-worker-heartbeat-repository` + `profile-build-run-sweeper` readiness checks.
- `src/server.ts`: network server entrypoint for local API process startup.
- `src/source-import-service.ts`: workspace/source import orchestration over persona-core normalization, ArtifactStore raw byte writes, and DB repository persistence.
- `src/trace-console-service.ts`: Trace Console read orchestration over `TraceConsoleRepository` with typed API error mapping. 087-A adds a strictly read-only (SELECT-only + read-only object get) model-call surface over an optional `PersonaChatModelCallRepository` + `ArtifactStore`: `listPersonaChatModelCalls` returns the reference rows, and `getPersonaChatModelCallPayload` reconstructs the object key from the reference fields via `buildPersonaChatModelCallArtifactKey` (never parsing `artifactUri`), returns the parsed payload, and degrades a dangling reference (empty `artifactUri` or a missing object) to HTTP 200 with `payload: null` + `reason: "payload_missing"` rather than a 404; a scope/id mismatch returns a typed `CHAT_MODEL_CALL_NOT_FOUND` 404.
- `src/zod-route.ts`: Zod-powered Fastify route registration helper with optional route-local validation error mapping and an optional route-level `bodyLimit` that maps Fastify's `FST_ERR_CTP_BODY_TOO_LARGE` to the typed 413 `file_too_large` envelope.

## Implemented Business Logic

- Fastify is the Product API framework boundary.
- System routes expose `/api/system/health` and `/api/system/ready` for foundation readiness plus configured runtime dependency checks.
- `registerZodRoute` parses route params, query input, and body input with Zod before handlers receive typed values.
- API errors return typed, redacted JSON envelopes with request ids and optional validation issues.
- `/openapi.json` exports an OpenAPI 3.1 document for registered routes.
- `POST /api/workspaces` creates durable workspace rows through `WorkspaceService`.
- `GET /api/workspaces` returns repository-backed workspace catalog rows with optional active profile commit metadata from `persona_heads`, and `GET /api/workspaces/:workspaceId/home-summary` returns a repository-backed Workspace Home read model with module counts/statuses, next action, and activity from Postgres product tables.
- `POST /api/workspaces/bulk-delete` deletes selected workspaces all-or-nothing through `WorkspaceService` and the repository cascade root.
- `POST /api/workspaces/:workspaceId/sources` imports Feishu text or canonical JSONL, stores raw source bytes through `ArtifactStore`, persists source/canonical/quality rows in Postgres, and returns typed import metadata.
- `src/server.ts` now injects real `SourceImportService`, `RoleBindingService`, `ProfileBuildService`, `ProfilePreviewService`, `PersonaChatService`, `AgentChatTranscriptImportService`, and `TraceConsoleService` instances for normal dev/runtime API startup instead of leaving workspace, role, profile-build, profile-preview, persona-chat, agent-chat-import, and trace routes dependency-empty.
- Runtime source import uses `DATABASE_URL` or the local Docker Postgres default, and stores source artifacts through the `ArtifactStore` selected by `ARTIFACT_STORE_DRIVER` (`minio`/`s3` → `S3ArtifactStore`, whose bucket is self-provisioned at startup via `ensureBucket()`; `local` → `LocalArtifactStore` under `PERSONA_LOCAL_WORKSPACE_DIR`).
- Parser failures return `SOURCE_IMPORT_PARSE_ERROR` without writing source document rows.
- `POST /api/workspaces/:workspaceId/roles`, `GET /api/workspaces/:workspaceId/roles`, and `PATCH /api/workspaces/:workspaceId/roles/:roleId` manage the target/context Role Registry with user-owned `displayName` and `note`; `other` is excluded from registry responses.
- `GET /api/workspaces/:workspaceId/sources` returns imported source binding summaries with source speaker, confirmed binding, canonical message counts, `bindingStatus`, and `canDelete`.
- `GET /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers` returns source-local speakers, current binding rows, and saved per-speaker binding drafts.
- `PUT /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers/:sourceSpeakerId/binding-draft` upserts one speaker's saved draft (`bind_existing_target|create_new_target|bind_existing_context|create_new_context|bind_draft_person|other`) without creating roles or effective bindings; it rejects display names already registered by a workspace role or another speaker's create_new draft with `DRAFT_DISPLAY_NAME_TAKEN`, invalid draft-person origins with `DRAFT_ORIGIN_INVALID`, and processed sources with `SOURCE_ALREADY_PROCESSED`.
- `POST /api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings` accepts an empty body and transactionally commits the saved drafts: exactly one draft per source speaker is required, `create_new_*` drafts each create one role, `bind_draft_person` drafts bind to the role created for their origin speaker's draft (so multiple aliases merge onto one person), and all drafts for the source are deleted on success.
- `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId` deletes only pending unbound sources and rejects processed source history deletion.
- `POST /api/workspaces/:workspaceId/profile-builds` validates source readiness, extractable canonical message availability, confirmed speaker bindings, and role class buckets before creating a queued build run and durable queue outbox row. Task 086 run lifecycle guard: the service first runs an inline reconcile that expires any stale queued/lease-expired run for the workspace (`failureCode` `WORKER_UNAVAILABLE`/`RUN_LEASE_EXPIRED`, terminating undelivered outbox rows), so a zombie run left by a dead worker cannot permanently 409 later starts; it then applies a worker-liveness health gate and answers `503 WORKER_UNAVAILABLE` when no fresh `worker_heartbeats` row (within `WORKER_HEALTH_FRESHNESS_MS`, default 45s) covers the `profile-build` queue. Single-flight: when the workspace still has a queued or running build run, the route answers `409 PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` (repository pre-check plus the partial-unique-index 23505 backstop) whose `message` names the in-flight `runId`; the gate reopens once that run reaches a terminal state. A resident sweeper (`PROFILE_BUILD_SWEEP_INTERVAL_MS`, default 30s) runs the same reconcile without a client present.
- `GET /api/workspaces/:workspaceId/profile-preview` returns target roles, active commit metadata, sanitized active or historical PersonaDocument domains, version timeline metadata, role display names, empty-state reasons, and (B6b, when the previewed commit is tied to a run) additive `sectionStatuses` + `noEvidenceReasons` for the five-domain tri-state badge.
- Profile Preview only lists target roles as PersonaDocument owners, treats context role requests as `target_not_found`, supports optional `targetRoleId` and `commitId`, and never exposes provider traces or raw source text fields.
- `POST /api/workspaces/:workspaceId/profile-preview/restore-head` moves the selected target role head to an existing Persona version through `ProfileBuildRepository.restorePersonaHead`, validates route/body workspace agreement, writes a restore audit row, and does not create a new commit or PersonaDocument.
- `POST /api/workspaces/:workspaceId/persona-chat/sessions` starts durable Persona Chat session metadata only after Profile Preview proves the target role has an active PersonaDocument.
- Persona Chat session start rejects missing target roles with `TARGET_ROLE_NOT_FOUND` and target roles without active PersonaDocuments with `PERSONA_CHAT_TARGET_NOT_READY`.
- `GET /api/workspaces/:workspaceId/persona-chat/sessions` lists durable workspace Persona Chat sessions.
- `GET /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId` returns session detail with target role and commit metadata.
- `GET /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages` returns immutable persisted Persona Chat messages.
- `POST /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages` accepts only `messageText`, trims it, persists a `user` message, creates a pending `chat-response / generate_persona_chat_reply` outbox intent, and returns `202`.
- `GET /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages/:userMessageId/response-status` returns durable pending/completed/failed response status for a user message.
- Persona Chat message send does not create Persona Agent replies, call providers, update profile memory, move PersonaHeads, or import chat transcripts in this API slice.
- `POST /api/workspaces/:workspaceId/chat-transcript-imports` imports an explicit Persona Chat transcript as an `agent_chat_transcript` source, binds user/persona-agent speakers, and queues a Profile Build for only the allowed owner role.
- Normal runtime readiness includes `postgres-agent-chat-transcript-import-repository` and `agent-chat-transcript-import-service`, so the chat transcript import route no longer returns `API_DEPENDENCY_MISSING` outside deliberate DI tests.
- Agent Chat transcript import API errors map missing sessions/owner roles to 404 and ownership-policy violations to 400 without exposing internals.
- `GET /api/workspaces/:workspaceId/trace` returns read-only workspace summaries for imports, profile builds, Persona Chat sessions, queue outbox, worker runs, and trace issues.
- `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` returns read-only run, step, tool-call, provider-trace, version, head-movement, issue, and durable candidate observation detail for one profile build.
- Profile Build trace detail includes accepted/rejected candidate summaries from backend-owned `observation_records`, `evidence_refs`, and `trace_issues`; empty runs return an empty candidate detail object instead of placeholder claims.
- `GET /api/workspaces/:workspaceId/trace/chat/:sessionId` and `GET /api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` return read-only Persona Chat messages, tool calls, saved traces, reply-status audit state, and trace issues.
- 087-A: `GET /api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId/model-calls` lists provider model-call reference rows in `call_seq` order, and `GET .../model-calls/:modelCallId` returns one row plus its lazily-loaded ArtifactStore payload (a dangling reference degrades to 200 with `payload: null` + `reason: "payload_missing"`; a reference from another workspace/session/message returns 404 `CHAT_MODEL_CALL_NOT_FOUND`). Populated only when the worker ran the turn with `PERSONA_PROVIDER_TRACE` enabled.
- Trace Console routes map missing workspaces, runs, sessions, user messages, and model-call ids to typed 404 API envelopes.
- Transfer (ADR-020): export returns the head-snapshot-only package as pure JSON (file naming is client-side); person import is stateless two-phase (`import-plan` read-only analysis + `import` full re-verify and single-transaction write); workspace import restores a new workspace in one transaction; typed errors are `schema_version_mismatch` (409), `invalid_transfer_file` (400), `document_hash_mismatch` (409), `role_name_conflict` (409), `person_already_exists` (409), `file_too_large` (413), plus the 409 `transfer_import_replan_required` envelope carrying the freshest plan. user_self person imports always land as `identity_kind='imported'` (plan carries `wasUserSelf`); workspace imports preserve `user_self`.
- Every workspace-scoped route (`workspaces.ts`, `roles.ts`, `profile-builds.ts`, `profile-preview.ts`, `persona-chat.ts`, `trace-console.ts`, `agent-chat-imports.ts`) requires an authenticated user, resolved by `resolveAuthenticatedUserId` from either the `pm_session` cookie or a matching `EVAL_HARNESS_SERVICE_TOKEN` bearer token, and asserts that user owns the target `:workspaceId` via `requireWorkspaceOwnedByUser` before invoking its service.
- Workspaces gained a nullable `owner_id`; `POST /api/workspaces` assigns it to the authenticated user, `GET /api/workspaces` filters the catalog to it, and a foreign or missing workspace id returns the same generic `WORKSPACE_NOT_FOUND` 404 either way (no existence leak). Missing/invalid auth returns `401 AUTH_SESSION_REQUIRED`/`AUTH_SESSION_INVALID`.
- A fixed seeded `user_service_eval` account (see `packages/db` migration `0004_auth_users_sessions_workspace_owner.sql`) owns every pre-existing/eval-harness-created workspace; `packages/eval-harness`'s `EvalApiClient` sends `Authorization: Bearer $EVAL_HARNESS_SERVICE_TOKEN` when that env var is set, resolving to this same identity, so scripted eval runs keep working without a browser session.

## Dependencies

- Runtime: `@persona-memory/contracts`, `@persona-memory/db`, `@persona-memory/embedding` (Transfer embedding-config detection only), `@persona-memory/object-store`, `@persona-memory/persona-core`, `@fastify/cookie`, `@node-rs/argon2`, `jose`, `fastify`, `pg`, `pino`, `zod`.
- Test/dev inherited from the root workspace: TypeScript, Vitest, ESLint, and TypeScript ESLint.

## Consumers

- Current consumers: root `pnpm api:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Current consumers: root local runtime commands start the API through `pnpm --filter @persona-memory/api dev` and verify `GET /api/system/health`.
- Current consumers: future web route integration through OpenAPI and direct Fastify app tests.
- Current consumers: workspace home UI uses `GET /api/workspaces/:workspaceId/home-summary` through the same-origin Next proxy.
- Current consumers: workspace Profile Build UI uses `POST /api/workspaces/:workspaceId/profile-builds` through the same-origin Next proxy.
- Current consumers: workspace Profile Preview UI uses `GET /api/workspaces/:workspaceId/profile-preview` and `POST /api/workspaces/:workspaceId/profile-preview/restore-head` through same-origin Next proxy routes.
- Current consumers: workspace Persona Chat UI uses session list/detail/message/response-status routes through same-origin Next proxies.
- Future consumers: deeper `apps/web` trace detail pages, worker task/outbox routes, provider-backed chat reply orchestration, and merge/version result APIs.

## Local Import Smoke Test

Preferred role commands:

- `pnpm local:dev:start` starts Docker dependencies, applies migrations, and starts API, Web, and Worker without creating test data.
- `pnpm local:test-user:start` starts the stack and creates one test workspace through `POST /api/workspaces`.
- `pnpm local:test:restart` restarts repo-managed app processes without clearing API data.
- `pnpm local:integration:reset-start -- --yes` clears local Docker volumes before restarting the API stack.

Manual equivalent:

1. Start durable dependencies: `docker compose up -d postgres redis minio`. The S3/MinIO bucket is created automatically by the API at startup via `ArtifactStore.ensureBucket()` (no separate init step).
2. Apply DB migrations: `npx -y pnpm@9.15.4 db:migrate`.
3. Start the API with the eval-harness bearer bypass enabled: `EVAL_HARNESS_SERVICE_TOKEN=local-smoke-token npx -y pnpm@9.15.4 --filter @persona-memory/api dev`.
4. Every route below requires auth; either register a real account and reuse its `Set-Cookie` value, or use the bearer token configured above:
   ```sh
   curl -sS -X POST http://127.0.0.1:8787/api/auth/register \
     -H 'content-type: application/json' \
     -d '{"email":"smoke@example.com","password":"local-smoke-password"}'
   ```
5. Create a workspace (using the bearer token; substitute a `Cookie: pm_session=...` header instead to test the real browser flow):
   ```sh
   curl -sS -X POST http://127.0.0.1:8787/api/workspaces \
     -H 'content-type: application/json' \
     -H 'authorization: Bearer local-smoke-token' \
     -d '{"displayName":"Local Import Smoke"}'
   ```
6. Import a Feishu text source with the returned workspace id:
   ```sh
   curl -sS -X POST http://127.0.0.1:8787/api/workspaces/<workspaceId>/sources \
     -H 'content-type: application/json' \
     -H 'authorization: Bearer local-smoke-token' \
     -d '{"sourceKind":"uploaded_conversation","sourceFormat":"feishu_text","filename":"feishu_input.txt","rawText":"说话人 1 00:01\n你好"}'
   ```
