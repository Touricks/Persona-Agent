# Runtime Flow Architecture

Status: Accepted synthesis
Owner: Architecture maintainers
Last Updated: 2026-07-01
Applies To: Import, Profile Build, Profile Preview, Persona Chat, Trace
Depends On: `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`, `05-profile-build-workflow.md`, `14-chat-session-message-api.md`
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
- profile preview read;
- chat session start and durable message send;
- chat-response worker;
- chat trace detail;
- explicit chat transcript import.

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
- Trace Console has no POST/PATCH/DELETE write actions.

## 7. Open Decisions

- Whether Profile Build progress should poll or use server-sent events in P1.
- Whether Trace overview is split into evaluator and developer modes.

## 8. Related Docs

- `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`
- `docs/persona_memory_v10/architecture/05-profile-build-workflow.md`
- `docs/logs/task_summary/041-chat-session-message-api.md`
- `docs/logs/task_summary/044-chat-transcript-import-runtime-ui.md`
