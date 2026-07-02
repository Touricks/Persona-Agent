# apps/api

Status: UI Migration Phase 4 Profile Preview version and restore API.

## Code Files

- `src/agent-chat-transcript-import-service.ts`: Agent Chat transcript import orchestration over `AgentChatTranscriptImportRepository`.
- `src/api.test.ts`: Fastify injection tests for system routes, Zod validation errors, redaction, OpenAPI export, workspace catalog/home summary, source import, role registry, speaker binding, profile build, profile preview read/restore, trace candidate detail, and Agent Chat transcript import routes.
- `src/app.ts`: Fastify app factory that registers error handling, system routes, workspace/source routes, role/binding routes, profile build routes, Agent Chat import routes, and OpenAPI export without binding a port.
- `src/errors.ts`: typed API error classes, validation mapping, redaction, and Fastify error handler registration.
- `src/index.ts`: public re-export entrypoint for API foundation modules.
- `src/openapi.ts`: OpenAPI 3.1 document builder from route metadata.
- `src/persona-chat-service.ts`: Persona Chat orchestration for target-ready session start, session list/detail reads, message list reads, user-message send command, and response-status reads over `PersonaChatTraceRepository`.
- `src/profile-build-service.ts`: profile build orchestration over `ProfileBuildRepository`.
- `src/profile-preview-service.ts`: Profile Preview read orchestration over `ProfilePreviewRepository` and restore-head orchestration over `ProfileBuildRepository`.
- `src/role-binding-service.ts`: role registry, speaker binding, pending source deletion, and raw artifact discard orchestration over `RoleRepository`.
- `src/routes/agent-chat-imports.ts`: Agent Chat transcript import route for explicit user-owned memory update starts.
- `src/routes/persona-chat.ts`: Persona Chat session list, session creation, session detail, message list, user-message send, and response-status routes.
- `src/routes/profile-builds.ts`: profile build start route for queued workflow skeleton runs.
- `src/routes/profile-preview.ts`: Profile Preview routes for active or requested PersonaDocument dashboard reads and restore-head commands.
- `src/routes/roles.ts`: workspace role create/list/update routes plus source binding summary, source speaker list, binding confirmation, and pending source deletion routes.
- `src/routes/system.ts`: dependency-neutral health and readiness routes.
- `src/routes/trace-console.ts`: GET-only Trace Console routes for workspace overview, profile build detail, Persona Chat session detail, and Persona Chat message detail.
- `src/routes/workspaces.ts`: workspace catalog, Workspace Home summary, single delete, bulk delete, and workspace source import routes with Zod body and path-param parsing.
- `src/runtime-services.ts`: runtime dependency factory for loading `.env.local`, creating pg-backed workspace/source/role/profile-build/profile-preview/persona-chat/agent-chat-import/trace repositories, injecting runtime services, and selecting the configured `ArtifactStore`.
- `src/server.ts`: network server entrypoint for local API process startup.
- `src/source-import-service.ts`: workspace/source import orchestration over persona-core normalization, ArtifactStore raw byte writes, and DB repository persistence.
- `src/trace-console-service.ts`: Trace Console read orchestration over `TraceConsoleRepository` with typed API error mapping.
- `src/zod-route.ts`: Zod-powered Fastify route registration helper with optional route-local validation error mapping.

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
- Runtime source import uses `DATABASE_URL` or the local Docker Postgres default, and stores source artifacts through `S3ArtifactStore` when S3/MinIO settings are present or `LocalArtifactStore` when `PERSONA_LOCAL_WORKSPACE_DIR` is configured.
- Parser failures return `SOURCE_IMPORT_PARSE_ERROR` without writing source document rows.
- `POST /api/workspaces/:workspaceId/roles`, `GET /api/workspaces/:workspaceId/roles`, and `PATCH /api/workspaces/:workspaceId/roles/:roleId` manage the target/context Role Registry with user-owned `displayName` and `note`; `other` is excluded from registry responses.
- `GET /api/workspaces/:workspaceId/sources` returns imported source binding summaries with source speaker, confirmed binding, canonical message counts, `bindingStatus`, and `canDelete`.
- `GET /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers` returns source-local speakers and current binding rows.
- `POST /api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings` transactionally confirms one decision for every source speaker using `bind_existing_target`, `create_new_target`, `bind_existing_context`, `create_new_context`, or `other`.
- `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId` deletes only pending unbound sources and rejects processed source history deletion.
- `POST /api/workspaces/:workspaceId/profile-builds` validates source readiness, extractable canonical message availability, confirmed speaker bindings, and role class buckets before creating a queued build run and durable queue outbox row.
- `GET /api/workspaces/:workspaceId/profile-preview` returns target roles, active commit metadata, sanitized active or historical PersonaDocument domains, version timeline metadata, role display names, and empty-state reasons for Profile Preview.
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
- Trace Console routes map missing workspaces, runs, sessions, and user messages to typed 404 API envelopes.
- The API foundation does not implement auth/session guards yet because local `AUTH_SECRET` is not configured.

## Dependencies

- Runtime: `@persona-memory/contracts`, `@persona-memory/db`, `@persona-memory/object-store`, `@persona-memory/persona-core`, `fastify`, `pg`, `pino`, `zod`.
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

1. Start durable dependencies: `docker compose up -d postgres redis minio` and initialize the bucket with `docker compose --profile setup up minio-init`.
2. Apply DB migrations: `npx -y pnpm@9.15.4 db:migrate`.
3. Start the API: `npx -y pnpm@9.15.4 --filter @persona-memory/api dev`.
4. Create a workspace:
   ```sh
   curl -sS -X POST http://127.0.0.1:8787/api/workspaces \
     -H 'content-type: application/json' \
     -d '{"displayName":"Local Import Smoke"}'
   ```
5. Import a Feishu text source with the returned workspace id:
   ```sh
   curl -sS -X POST http://127.0.0.1:8787/api/workspaces/<workspaceId>/sources \
     -H 'content-type: application/json' \
     -d '{"sourceKind":"uploaded_conversation","sourceFormat":"feishu_text","filename":"feishu_input.txt","rawText":"说话人 1 00:01\n你好"}'
   ```
