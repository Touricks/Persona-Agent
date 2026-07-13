# Runtime Flow Architecture

Status: Accepted synthesis
Owner: Architecture maintainers
Last Updated: 2026-07-02
Applies To: Import, Profile Build, Profile Preview, Persona Chat, Trace
Depends On: `docs/core/techstack/03-redis-worker-runtime.md`, `05-profile-build-workflow.md`, `14-chat-session-message-api.md`
Blocks: Workflow and UI migration changes
Decision State: Accepted

## 1. Executive Summary

Runtime flows use a consistent pattern:

```text
Browser -> Next same-origin proxy -> Fastify API -> service -> repository -> Postgres
                                                   -> queue_outbox -> BullMQ worker
```

Postgres owns durable state. Redis/BullMQ delivers work. The UI reads state back
from API read models.

## 2. Current Reality

Implemented flows:

- source import;
- speaker binding and processed source history;
- profile build start, extraction, verification, merge, version save, retention cleanup, trace finalization;
- profile build failure propagation: exhausted or unrecoverable worker jobs mark the run `failed` (visible in Profile Build UI and Trace);
- profile preview read;
- chat session start and durable message send;
- chat-response worker, including failure propagation to `queue_outbox.status = 'failed_final'` so response-status reports `failed`;
- chat reply polling: the chat page polls `GET .../response-status` every 2 seconds until the reply is `completed` or `failed`, then refreshes the thread;
- chat trace detail;
- explicit chat transcript import.

### 2.1 Failure Propagation

The BullMQ worker factory attaches a `failed` listener with an `onJobExhausted`
callback (`apps/worker/src/worker-runtime.ts`). The callback fires when a job
has no retries left (`attemptsMade >= attempts`, default attempts = 3) or the
error is unrecoverable. Final-classified errors (`WorkerFinalValidationError`,
`WorkerFinalInvariantError`, cancelled) are wrapped in
`WorkerUnrecoverableError` so they fail on the first attempt instead of burning
retries.

Per queue, exhaustion writes a durable, redacted failure state:

- profile-build: `markProfileBuildRunFailed` transitions
  `profile_build_runs.status` to `failed` (guarded: only from
  `queued`/`running`, idempotent, never overwrites a completed run) and marks
  unfinished `profile_build_steps` as failed.
- chat-response: `markFailedFinalByJobId` flips `queue_outbox.status` to
  `failed_final` by deterministic job id, which drives the response-status
  `failed` state.

Failure summaries store only short redacted codes (for example
`WORKER_RETRYABLE_PROVIDER`), never raw provider error text.

Known gap: if the worker process is not running at all, jobs stay queued and
runs/replies remain `queued`/`pending` indefinitely (no staleness sweeper yet;
tracked in `docs/audit/claude/20260702_quality_test_roadmap.md` Phase 2).

## 3. Target State

UI migration should make workflow state legible:

- every module should show why it is ready, waiting, or blocked;
- long-running work should show durable run ids only as secondary metadata;
- primary copy should explain the user-visible meaning of each step;
- Trace should remain a drill-down, not the main user explanation.

## 4. Contracts / Interfaces

Key route groups:

- Workspaces: `/api/workspaces`
- Sources: `/api/workspaces/:workspaceId/sources`
- Roles: `/api/workspaces/:workspaceId/roles`
- Profile Build: `/api/workspaces/:workspaceId/profile-builds`
- Profile Preview: `/api/workspaces/:workspaceId/profile-preview`
- Persona Chat: `/api/workspaces/:workspaceId/persona-chat/sessions`
- Chat Import: `/api/workspaces/:workspaceId/chat-transcript-imports`
- Trace: `/api/workspaces/:workspaceId/trace`

## 5. Implementation Slices

- Keep Next route handlers as BFF-lite proxies only.
- Keep workflow writes in Fastify services/repositories.
- Keep worker handlers idempotent and contract-parsed.
- Keep browser state as UI state only, never product truth.

## 6. Acceptance Tests

- Browser validates click paths after route/API changes.
- Product API and Next proxy both return expected envelopes.
- Duplicate worker jobs and duplicate chat imports are idempotent.
- Workspace model-call Trace has no POST/PATCH/DELETE write actions.

## 7. Open Decisions

- Decided (2026-07-02): Profile Build and Persona Chat progress both use
  2-second polling against persisted read models. Server-sent events remain an
  optional P1 optimization, not a requirement.
- Decided by 101 (2026-07-13): Trace is one model-only observatory for the
  workspace owner. Evaluator/business/operations audit is not a Trace mode; if
  needed, it requires a separately specified Workspace Operations/Audit route.
- Whether a staleness sweeper should mark runs/replies failed when the worker
  process is offline (roadmap Phase 2).

## 8. Related Docs

- `docs/core/techstack/03-redis-worker-runtime.md`
- `docs/core/techstack/05-profile-build-workflow.md`
- `docs/logs/task_summary/041-chat-session-message-api.md`
- `docs/logs/task_summary/044-chat-transcript-import-runtime-ui.md`
