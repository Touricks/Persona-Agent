# Contract Mapping

Status: Accepted synthesis
Owner: API and contracts maintainers
Last Updated: 2026-07-10
Applies To: Product API, Next proxies, Postman, UI migration
Depends On: `packages/contracts`, `apps/api/src/routes`, `apps/web/app/api`
Blocks: UI/API integration changes
Decision State: Accepted

## 1. Product API Route Map

| Area | Product API route |
|---|---|
| System | `GET /api/system/health`, `GET /api/system/ready`, `GET /openapi.json` |
| Workspaces | `GET/POST /api/workspaces`, `GET/PATCH/DELETE /api/workspaces/:workspaceId`, `POST /api/workspaces/bulk-delete` |
| Sources | `POST /api/workspaces/:workspaceId/sources`, `GET /api/workspaces/:workspaceId/sources`, `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId` |
| Roles | `GET/POST /api/workspaces/:workspaceId/roles`, `PATCH /api/workspaces/:workspaceId/roles/:roleId` |
| Speaker binding | `GET /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers`, `POST /api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings` |
| Profile Build | `POST /api/workspaces/:workspaceId/profile-builds` (409 `PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` when the workspace already has a queued/running run) |
| Profile Preview | `GET /api/workspaces/:workspaceId/profile-preview`, `POST /api/workspaces/:workspaceId/profile-preview/restore-head` |
| Persona Chat | `GET/POST /api/workspaces/:workspaceId/persona-chat/sessions`, session detail/messages/response-status subroutes |
| Chat Import | `POST /api/workspaces/:workspaceId/chat-transcript-imports` |
| Trace | `GET /api/workspaces/:workspaceId/trace`, `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`, chat trace detail routes |

## 2. Next Proxy Rule

Next route handlers are same-origin proxies for web UI. They should:

- forward to Fastify Product API;
- preserve typed error envelopes;
- avoid owning workflow logic;
- avoid hardcoded browser-facing localhost URLs in clients.

## 3. Core DTO Families

| DTO family | Source package | UI consumers |
|---|---|---|
| Workspace | `packages/contracts/src/workspace.ts` | Workbench, AppShell, Workspace Home |
| Source and roles | `workspace.ts`, `roles.ts` | Import, Roles, Profile Build |
| Profile Build | `profile-build.ts`, `trace-console.ts` | Profile Build, Trace |
| Profile Preview | `profile-preview.ts` | Profile Preview, Chat entry |
| Persona Chat | `chat.ts` | Chat entry, Chat session, Trace |
| Queue | `queue.ts` | Worker tests, Trace, readiness |

Workspace DTO constraints (2026-07-02):

- `displayName` in create/update requests must be 1-15 characters after
  trimming (`workspaceDisplayNameMaxLength` exported from contracts; enforced
  by contract refine, API validation, and input `maxLength`). Legacy over-long
  names were truncated by data migration
  `packages/db/migrations/0003_workspace_display_name_limit.sql`.
- `GET /api/workspaces/:workspaceId` responses include an optional
  `activeProfile { commitNumber, targetRoleDisplayName, activeHeadCount }`
  summary of the newest active persona head; the AppShell sidebar renders it as
  `Profile commit #N`.

Persona Chat response-status (2026-07-02): the per-user-message
response-status DTO is `{ status: "pending" | "completed" | "failed",
personaMessageId?, traceId?, failureCode? }`. `failed` is driven by
`queue_outbox.status = 'failed_final'`, written when the chat-response worker
job exhausts retries; `failureCode` is a short redacted code such as
`WORKER_RETRYABLE_PROVIDER`. The chat page polls this route every 2 seconds
while status is `pending`.

Profile Build single-flight (2026-07-10): a workspace allows at most one
`queued`/`running` profile build run. Duplicate
`POST /api/workspaces/:workspaceId/profile-builds` returns HTTP 409 with
`errorCode = PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` (contract constant
`profileBuildRunConflictErrorCode` in `packages/contracts/src/profile-build.ts`).
The 409 message mentions the existing runId for humans, but clients must not
parse it: the web UI recovers the existing run via the trace overview
(`resolveInFlightRunId`) and resumes polling. Enforcement is a partial unique
index (`profile_build_runs_workspace_single_flight_idx`) plus an
in-transaction pre-check; both paths return the same error code. The old
assumption that one workspace may run multiple builds concurrently is
obsolete.

Profile Preview restore uses `ProfilePreviewRestoreHeadRequest` and
`ProfilePreviewRestoreHeadResponse` through the same-origin Next proxy. It moves
the active head to an existing Persona version and writes audit state; it does
not create a new PersonaDocument commit.

## 4. Error Envelope Expectations

UI should render typed API errors with:

- `errorCode`;
- `message`;
- optional `statusCode`;
- optional `issues`.

Do not collapse typed errors into generic "failed" copy when the route provides
useful domain information.

## 5. Postman Policy

Feature-specific collections must be created by copying
`docs/core/testing/postman/root.json` into
`docs/core/testing/postman/version/{timestamp}-{summary}.json`.
Do not edit `root.json` directly for feature additions.
