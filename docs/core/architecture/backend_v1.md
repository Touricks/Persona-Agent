# Backend Architecture

Status: Accepted synthesis
Owner: Backend maintainers
Last Updated: 2026-07-03
Applies To: Fastify API, repositories, workers, queues, storage, traces
Depends On: `docs/core/architecture/techstack/02-persistence-postgres.md`, `03-redis-worker-runtime.md`, `11-technical-stack-and-preflight.md`
Blocks: Backend changes and UI route assumptions
Decision State: Accepted

## 1. Executive Summary

The backend is split into Product API, worker runtime, contracts, and durable
repositories. Fastify parses commands and queries. Workers execute long-running
jobs. Repositories own transactions and durable truth.

## 2. Current Reality

Processes:

```text
apps/web      Next.js / React / MUI
apps/api      Fastify Product API
apps/worker   BullMQ workers and outbox publisher
postgres      durable truth
redis         queue runtime
minio/local   artifact store
qdrant        memory RAG vector index (ADR-018; never product truth, rebuildable from Postgres)
```

Important packages:

- `packages/contracts`: Zod API/queue/provider/tool schemas.
- `packages/db`: repositories and Drizzle schema. SQL migrations live in
  `packages/db/migrations/` (`0000` schema baseline through `0009`; notable
  later migrations: `0004_auth_users_sessions_workspace_owner.sql` adds
  `users`/`sessions` and `workspaces.owner_id` and seeds the fixed
  `user_service_eval` service account; `0005_speaker_binding_drafts`;
  `0006_profile_build_completed_partial`;
  `0007_persona_document_v2_relationship_entries`;
  `0008_persona_document_v12_memory_layout` (ADR-019);
  `0009_chat_session_summary_identity_origin` (chat E5/E6)). `0000` is kept
  evergreen — it already includes every later migration's cumulative schema
  shape — so fresh test schemas (which apply only `0000`) match real
  incrementally-migrated databases.
- `packages/persona-core`: deterministic policy and formatting.
- `packages/ai`: prompt/schema registry and shared provider transport client.
- `packages/deepagent-runtime`: orchestration and tools.
- `packages/embedding`: shared embedding client for the Byte Ark endpoint
  (`EMBEDDING_*`), consumed by chat memory RAG and eval-harness drift analysis
  (ADR-018 Addendum).

### 2.1 Worker Failure Handling (2026-07-02)

`apps/worker/src/worker-runtime.ts` owns job-exhaustion propagation:

- `createQueueWorker` attaches a BullMQ `failed` listener; when a job has no
  retries left (`attemptsMade >= attempts`) or the error is unrecoverable, an
  optional per-queue `onJobExhausted` callback fires. The listener never
  throws; exhaustion side effects are best-effort and idempotent.
- Final-classified errors (`WorkerFinalValidationError`,
  `WorkerFinalInvariantError`, cancelled) are wrapped in
  `WorkerUnrecoverableError` (a BullMQ `UnrecoverableError` subclass that keeps
  the classification) so they fail on the first attempt.
- `exhaustionFailureCode` maps the error classification to a short redacted
  code (`WORKER_<CLASSIFICATION>`); raw provider text is never persisted into
  product read models.
- Queue wiring lives in `apps/worker/src/dev-worker.ts`: profile-build calls
  `ProfileBuildRepository.markProfileBuildRunFailed`; chat-response calls
  `QueueOutboxRepository.markFailedFinalByJobId` (deterministic job id).

New repository surfaces:

- `ProfileBuildRepository.markProfileBuildRunFailed` (packages/db): transitions
  a run to `failed` only from `queued`/`running`, marks unfinished steps
  failed, merges `{failureCode}` into the result summary. No-op once terminal.
- `QueueOutboxRepository.markFailedFinalByJobId` (apps/worker): flips a sent
  outbox row to `failed_final` with a redacted error code; idempotent.
- `WorkspaceRepository.getWorkspaceActiveProfileSummary` (packages/db): newest
  active persona head summary (`commitNumber`, `targetRoleDisplayName`,
  `activeHeadCount`) for the workspace detail read model.

### 2.2 Auth and Workspace Ownership (2026-07-03)

Fastify (`apps/api`) owns the auth source of truth; Next.js middleware only
verifies the session cookie's signature/expiry for root-route redirect UX,
never as an authorization boundary:

- `AuthService` (`apps/api/src/auth-service.ts`): register/login hash the
  password with `@node-rs/argon2`, create a durable `sessions` row (random
  session id, 30-day expiry with sliding renewal past the half-life
  threshold), and sign a compact `{sub, sid, exp}` JWT with `jose` as the
  `pm_session` httpOnly cookie value. Fastify re-verifies the JWT signature
  and the durable session row on every request; the JWT is never trusted
  alone.
- `resolveAuthenticatedUserId` (`apps/api/src/auth-guard.ts`) accepts either
  the `pm_session` cookie or an `Authorization: Bearer` token matching
  `EVAL_HARNESS_SERVICE_TOKEN`, resolving the latter to the fixed
  `user_service_eval` account — this keeps `packages/eval-harness`'s
  unauthenticated HTTP client working without a browser session.
- Every workspace-scoped route (workspaces, roles, profile-builds,
  profile-preview, persona-chat, trace-console, agent-chat-imports) calls
  `requireWorkspaceOwnedByUser`, which returns the same generic
  `404 WORKSPACE_NOT_FOUND` for both a missing and a foreign workspace id (no
  existence leak).
- `workspaces.owner_id` is nullable; `POST /api/workspaces` assigns it,
  `GET /api/workspaces` filters by it. The seeded `user_service_eval` account
  owns pre-existing and eval-harness-created workspaces.
- `apps/web/proxy.ts` verifies the same JWT with `jose` (edge-safe, no DB
  call) purely to route `/` to `/workbench` or `/landing`; the Next.js proxy
  (`apps/web/src/import/import-api-proxy.ts`) forwards the `cookie` request
  header and every upstream `Set-Cookie` response header so the cookie
  survives the same-origin proxy hop.

## 3. Target State

Backend changes must keep these ownership lines:

- API services call repositories, not raw SQL business logic.
- Worker handlers parse queue payloads and call services/repositories.
- Queue outbox is durable in Postgres; Redis is delivery runtime.
- Object storage stores artifacts; DB metadata remains authoritative.
- Provider outputs are parsed, verified, and never direct product truth.

## 4. Contracts / Interfaces

Readiness:

- `/api/system/health`
- `/api/system/ready`
- `/openapi.json`

Auth:

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`,
  `GET /api/auth/session`.

Critical dependency readiness includes auth, workspace, source import, role
binding, profile build, profile preview, persona chat, chat transcript
import, and Trace Console services.

## 5. Implementation Slices

- Repository transaction tests before service wiring.
- API route tests for dependency-present and dependency-missing paths.
- Worker idempotency tests for duplicate delivery.
- Postman collections for API-backed workflow changes.

## 6. Acceptance Tests

Required commands:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

Provider-backed work also requires provider readiness before implementation.

## 7. Open Decisions

- Static OpenAPI artifact generation can be added later; the current API exports
  `/openapi.json` at runtime.
- OAuth/social login (the Landing page's disabled "Continue with Google"
  affordance) is not yet implemented; email+password is the only v1 auth
  method. See § 2.2 for the accepted auth model.

## 8. Related Docs

- `docs/core/architecture/techstack/02-persistence-postgres.md`
- `docs/core/architecture/techstack/03-redis-worker-runtime.md`
- `docs/core/architecture/techstack/11-technical-stack-and-preflight.md`
