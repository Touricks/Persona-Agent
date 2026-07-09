---
type: feat
scope: chat
layers: [api,web,worker]
status: completed
date: 2026-07-01
---

# Task 044 Summary: Chat Transcript Import Runtime UI

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07011800-chatmodule/s4.md` and `specs/033-chat-transcript-import-runtime-ui` Phase 4.

This task wires the explicit Persona Chat transcript import runtime path and adds the user-triggered chat page action. It does not make ordinary chat mutate long-term memory by default, does not change Persona Chat reply generation, and does not add proactive messages.

## Runtime Injection Changes

- `apps/api/src/runtime-services.ts` now constructs `AgentChatTranscriptImportRepository` and `AgentChatTranscriptImportService` for normal runtime.
- `apps/api/src/server.ts` now passes `agentChatTranscriptImportService` into `createApiApp()`.
- `/api/system/ready` now includes:
  - `postgres-agent-chat-transcript-import-repository`;
  - `agent-chat-transcript-import-service`.
- The deliberate DI-missing behavior remains covered by tests, but the normal runtime route no longer returns `API_DEPENDENCY_MISSING`.

## API Behavior Changed

- `POST /api/workspaces/:workspaceId/chat-transcript-imports` is now reachable in the real API runtime.
- Duplicate imports for the same session and same allowed owner role are idempotent and return the existing import result.
- Duplicate imports for a different allowed owner role return the existing typed conflict path from the repository instead of silently creating duplicate product truth.
- The route still validates through existing contracts and service/repository boundaries.

## Worker And Outbox Behavior

- The existing `chat-transcript-import` worker remains repository-only and does not write `persona_documents`, `persona_version_commits`, `persona_heads`, or `persona_profile_blocks` directly.
- The import repository creates an `agent_chat_transcript` source, canonical messages, confirmed source speaker bindings, and a queued Profile Build run/outbox.
- The import path stays inside the normal source/profile-build workflow and does not patch PersonaDocument directly.

## UI Files Changed

- Added same-origin Next proxy:
  - `apps/web/app/api/workspaces/[workspaceId]/chat-transcript-imports/route.ts`
- Extended chat client:
  - `apps/web/src/chat/persona-chat-client.ts`
- Added chat session UI action:
  - `Import this chat to memory`
  - owner selector for eligible target roles excluding the simulated Persona Agent target;
  - confirmation dialog with explicit memory policy copy;
  - success result showing `sourceDocumentId`, `agent_chat_transcript`, Profile Build id, import policy, and Profile Build/Trace links.
- Trace Console remains read-only and has no import write action.

## Ownership Policy Enforcement

- User messages import only to the selected user-owned target role.
- Persona Agent messages are bound as context for relationship memory.
- Assistant system messages remain trace-only.
- Simulated target role profile updates from its own generated Persona Agent messages remain forbidden.

## Postman

Created `docs/logs/postman/version/202607011950-chat-transcript-import-runtime-ui.json` by copying `docs/logs/postman/root.json`.

Added folder `05 Explicit Chat Transcript Import` with smoke cases for:

- reading chat messages before import;
- importing a chat transcript explicitly;
- duplicate import idempotency;
- missing session typed error.

The collection uses generic variables and stores no provider keys, bearer tokens, DB URLs, Redis URLs, or raw source text.

## Tests

- Targeted tests:
  - `npx -y pnpm@9.15.4 test -- packages/db/src/agent-chat-transcript-import-repository.test.ts apps/api/src/api.test.ts apps/web/src/chat/persona-chat-client.test.ts apps/web/src/chat/persona-chat-import-proxy.test.ts apps/web/src/chat/PersonaChatSessionPage.test.tsx apps/web/src/trace/TraceConsoleChatDetailView.test.tsx apps/worker/src/queue-runtime.test.ts`: pass, 81 tests.
- Full validation:
  - `npx -y pnpm@9.15.4 typecheck`: pass.
  - `npx -y pnpm@9.15.4 test`: pass, 42 files and 255 tests.
  - `npx -y pnpm@9.15.4 lint`: pass.
  - `git diff --check`: pass.
- Postman JSON parse for `docs/logs/postman/version/202607011950-chat-transcript-import-runtime-ui.json`: pass.

## Runtime Smoke

- `npx -y pnpm@9.15.4 local:test:restart`: pass; API, Web, and Worker restarted.
- `/api/system/ready` showed the chat transcript import repository and service as ready.
- Product API smoke:
  - `POST http://127.0.0.1:8787/api/workspaces/:workspaceId/chat-transcript-imports` returned `201`.
  - Response included `sourceKind: agent_chat_transcript`, `canonicalMessageCount: 2`, a `sourceDocumentId`, confirmed speaker bindings, and a Profile Build run/outbox.
- Next proxy smoke:
  - `POST http://127.0.0.1:3000/api/workspaces/:workspaceId/chat-transcript-imports` returned `201`.
  - Duplicate import returned the same source/profile-build result through the idempotent path.
- Playwright browser smoke:
  - Opened `/workspaces/:workspaceId/chat/:sessionId`.
  - Verified `Memory import`, policy copy, owner selector, and `Import this chat to memory`.
  - Clicked the import action, confirmed the dialog, and verified success text with `sourceDocumentId`, `agent_chat_transcript`, Profile Build link, and Trace link.
  - Opened `/workspaces/:workspaceId/trace/chat/:sessionId` and verified `Import this chat to memory` / `Memory import` are absent.
  - Browser console showed only Next dev/HMR logs on Trace. The chat page's only error was the existing `favicon.ico` 404.

## Drift Scan

- `TODO|FIXME|stub|placeholder|mock|fake|dummy`: matches were acceptable test mocks, test names asserting no fake reply, mocked fetch boundaries, and the chat composer MUI placeholder text.
- Direct PersonaDocument write scan found only tests asserting no direct memory rows and no production write path from chat import.
- Worker handler inspection confirmed it delegates durable writes to `AgentChatTranscriptImportRepository`.

## Provider Note

This implementation does not add provider-backed behavior. The runtime smoke did not fake provider output; the existing Profile Build worker chain processed the queued run according to the current local provider/runtime configuration.

## Remaining Risks

- The explicit chat import immediately queues the normal Profile Build workflow, so local smoke can continue into extraction/merge behavior owned by earlier phases.
- The UI currently selects the first eligible non-agent target role by default. Future UX work may add stronger owner-selection affordances, but the current implementation preserves the product policy boundary.
