---
type: feat
scope: chat
layers: [api,db,worker,contracts]
status: completed
date: 2026-06-30
---

Task: Agent chat transcript import

Read:
- `docs/persona_memory_v10/product/PRD_v10.md` sections 3.1, 4, 5, 8.5, and Agent chat import gates.
- `docs/persona_memory_v10/architecture/05-profile-build-workflow.md` sections 9, 11, and 13.
- `docs/persona_memory_v10/architecture/01-contracts-dto.md` Agent chat transcript DTO section.
- `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md` chat transcript import queue row.

Implement:
- `specs/018-agent-chat-transcript-import/` spec, plan, data model, and tasks.
- `packages/contracts/src/chat.ts` Agent Chat import request/result schemas.
- `packages/contracts/src/queue.ts` `import_agent_chat_transcript` payload owner-role and policy metadata.
- `packages/db/src/agent-chat-transcript-import-repository.ts` transactional transcript source import, speaker binding, and queued profile build creation.
- `apps/api/src/agent-chat-transcript-import-service.ts` and `apps/api/src/routes/agent-chat-imports.ts` explicit Product API import route.
- `apps/worker/src/agent-chat-transcript-import-handler.ts` queue handler.
- `packages/provider-surface/src/index.ts` registry refs for Agent Chat import payload/result contracts.
- Module READMEs for contracts, db, api, worker, and provider-surface.

Acceptance:
- Unit/contract tests parse Agent Chat import request/result and queue payloads.
- DB integration tests verify successful import writes only source/binding/profile-build/queue rows and rejects simulated target profile updates.
- API integration tests verify `POST /api/workspaces/:workspaceId/chat-transcript-imports` queues a user-owned profile build.
- Worker integration tests verify `import_agent_chat_transcript` delegates to the same DB repository and writes no long-term memory rows.
- Provider availability check not required: Task 18 implementation is DB/queue orchestration and does not call provider-backed extraction or reply endpoints.

Validation:
- `pnpm contracts:check`: passed.
- `pnpm db:check`: passed.
- `pnpm api:check`: passed.
- `pnpm worker:check`: passed.
- `pnpm provider-surface:check`: passed.
- `pnpm typecheck`: passed.
- `pnpm test`: passed, 15 files and 73 tests.
- `pnpm lint`: passed.
- `git diff --check`: passed.
- `docker compose ps`: Postgres, Redis, and MinIO services healthy.
- Provider endpoint check: passed with HTTP 200; no secret values printed.
- Marker scan for `TODO|FIXME|stub|placeholder|mock|fake|dummy` in touched implementation files: no hits.
- Forbidden direct long-term memory write scan in chat import implementation files: no hits.
- `/test` and manual DTO builder scan in non-test implementation files: no hits.

Unresolved blockers:
- None for this slice.
