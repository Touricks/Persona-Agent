---
type: feat
scope: chat
layers: [api,db,web,contracts]
status: completed
date: 2026-07-01
---

# Task 041 Summary: Persona Chat Session Detail And Message API Skeleton

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07011800-chatmodule/s1.md` and `specs/030-chat-session-message-api` Phase 1.

This task adds durable Persona Chat session detail and user-message API boundaries. It does not implement provider-backed replies, DeepAgent orchestration, `chat-response` worker startup, chat transcript import UI, proactive messages, or profile memory updates from ordinary chat.

## Product Behavior

- Persona Chat session start success now shows `Open Chat` as the primary action and `Open Trace` as a secondary audit action.
- `/workspaces/:workspaceId/chat/:sessionId` renders session metadata, target role, commit metadata, persisted messages, empty state, composer, and pending reply status.
- Sending a message persists exactly one `user` message and creates a durable `queue_outbox` intent for `chat-response / generate_persona_chat_reply`.
- The browser authors only `messageText`; sender, response status, trace ids, commit ids, toolcall ids, and backend ids remain backend-owned.
- The UI never synthesizes fake Persona Agent replies. Persona Agent messages appear only when durable message/trace rows exist.

## Backend/API

- Added Persona Chat contracts for session list/detail, message list, send-message request/response, response status, and chat outbox summary.
- Extended `PersonaChatTraceRepository` with:
  - session list/detail reads;
  - message list reads;
  - `appendUserMessageAndEnqueueReply()`;
  - response-status read.
- Added Product API routes:
  - `GET /api/workspaces/:workspaceId/persona-chat/sessions`
  - `GET /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId`
  - `GET /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages`
  - `POST /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages`
  - `GET /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages/:userMessageId/response-status`
- The send-message transaction does not write PersonaDocuments, PersonaVersionCommits, PersonaHeads, profile blocks, source documents, or canonical conversation rows.

## Frontend

- Added same-origin Next proxies for all new Persona Chat Product API routes.
- Added `PersonaChatSessionPage` and route `/workspaces/:workspaceId/chat/:sessionId`.
- Extended `persona-chat-client.ts` to load sessions, session detail, messages, send messages, and read response status with contract-backed parsing.

## Postman

- Created `docs/logs/postman/version/202607011847-chat-session-message-api.json` by copying `docs/logs/postman/root.json`.
- Added smoke cases for session list, session detail, message list, send user message, and response status.
- The collection uses variables such as `baseUrl`, `workspaceId`, `chatSessionId`, and `userMessageId`; no provider keys or local connection secrets were added.

## Validation

- `npx -y pnpm@9.15.4 local:provider:check`: pass before implementation.
- `npx -y pnpm@9.15.4 test -- apps/api/src/api.test.ts`: pass, 43 tests.
- `npx -y pnpm@9.15.4 test -- packages/db/src/persona-chat-trace-repository.test.ts`: pass, 6 tests.
- `npx -y pnpm@9.15.4 test -- apps/web/src/chat/persona-chat-client.test.ts apps/web/src/chat/PersonaChatPage.test.tsx apps/web/src/chat/PersonaChatSessionPage.test.tsx`: pass, 15 tests.
- `npx -y pnpm@9.15.4 typecheck`: pass.
- `npx -y pnpm@9.15.4 test`: pass, 35 files and 224 tests.
- `npx -y pnpm@9.15.4 lint`: pass.
- `npx -y pnpm@9.15.4 web:check`: pass.
- `git diff --check`: pass.
- Postman JSON parse for `docs/logs/postman/version/202607011847-chat-session-message-api.json`: pass.
- Runtime restart: `npx -y pnpm@9.15.4 local:test:restart` reloaded API/Web/Worker so new routes were available to browser smoke.
- Playwright browser smoke: pass. Opened `/workspaces/workspace_821f9c1b-ea59-4b64-97ac-0559b045518e/chat`, clicked `Start session`, clicked `Open Chat`, sent `Playwright smoke 1782903285069`, verified the persisted user message and `Persona Agent reply pending`, and observed no console errors.

## Drift Scan

- `TODO|FIXME|stub|placeholder|mock|fake|dummy` over touched implementation files: no production mock/fake/stub drift.
- Acceptable matches:
  - documentation and tests asserting no fake Persona Agent replies;
  - `vi.fn().mockResolvedValueOnce` fetch boundary mocks in browser client tests;
  - MUI `TextField` `placeholder` prop for the user chat composer.

## Remaining Gaps

- The `chat-response` worker and provider-backed Persona Agent reply generation remain Phase 2.
- Response status stays pending until durable worker/trace rows are written by later phases.
