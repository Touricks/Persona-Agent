---
type: feat
scope: trace
layers: [web]
status: completed
date: 2026-07-01
---

# Task 043 Summary: Persona Chat Trace Detail UI

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07011800-chatmodule/s3.md` and `specs/032-chat-trace-detail-ui` Phase 3.

This task adds read-only Trace Console chat detail pages and same-origin proxies. It does not change chat generation behavior, does not add chat transcript import, and does not add Trace Console write actions.

## Next Proxies

Added same-origin Trace Console proxies:

- `GET /api/workspaces/[workspaceId]/trace`
- `GET /api/workspaces/[workspaceId]/trace/chat/[sessionId]`
- `GET /api/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]`

The trace client now defaults to same-origin API paths instead of hardcoded localhost. Server-rendered trace pages resolve the current Next request origin before calling those same-origin proxies.

## Trace UI Routes

Added workspace routes:

- `/workspaces/[workspaceId]/trace/chat/[sessionId]`
- `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]`

The shared chat trace detail view renders session metadata, user message, saved Persona Agent reply, target role ids, used commit ids, used profile block ids, ordered tool calls, reply-status result, final response provider summary, saved replyStatus, and policy/prompt/schema evidence available in persisted summaries.

## Chat Integration

- Chat session summary `Open Trace` now links to session-level trace detail.
- Completed user-message response status now shows a secondary `Open Trace` link to message-level trace detail when durable trace evidence exists.
- Trace Console overview Persona Chat rows now link to session-level detail.

## Read Model Fix

`TraceConsoleRepository.getPersonaChatTrace()` now scopes message-level detail to the selected user message and its associated `persona_agent` reply through the persisted `persona_chat_traces.trace_id` linkage. This avoids ambiguous multi-turn detail pages while keeping the repository read-only.

## Read-Only Boundary

- No Trace Console POST/PATCH/PUT/DELETE routes were added.
- No rerun, generation, transcript import, `/test`, or manual DTO builder UI was added.
- Trace pages render summary fields only; they do not expose raw secrets, raw full PersonaDocument JSON, or raw provider payloads.

## Postman

Created `docs/logs/postman/version/202607011930-chat-trace-detail-ui.json` by copying `docs/logs/postman/root.json`.

Added smoke cases for Trace overview, Chat session trace detail, and Chat message trace detail. The collection uses generic variables including `baseUrl`, `workspaceId`, `chatSessionId`, and `userMessageId`; it stores no provider keys, bearer tokens, DB URLs, Redis URLs, or raw source text.

## Tests

- `npx -y pnpm@9.15.4 test -- apps/web/src/trace/trace-console-client.test.ts apps/web/src/trace/trace-console-proxy.test.ts apps/web/src/trace/TraceConsoleChatDetailView.test.tsx apps/web/src/trace/TraceConsoleWorkspaceView.test.tsx apps/web/src/chat/PersonaChatSessionPage.test.tsx packages/db/src/trace-console-repository.test.ts apps/api/src/api.test.ts`: pass, 66 tests.
- `npx -y pnpm@9.15.4 typecheck`: pass.
- `npx -y pnpm@9.15.4 test`: pass, 41 files and 247 tests.
- `npx -y pnpm@9.15.4 lint`: pass.
- `git diff --check`: pass.
- Postman JSON parse for `docs/logs/postman/version/202607011930-chat-trace-detail-ui.json`: pass.

## Runtime Smoke

- `npx -y pnpm@9.15.4 local:test:restart`: pass; API, Web, and Worker restarted.
- Fastify message trace API returned one user message, one `persona_agent` reply, seven ordered tool calls, one trace, `usedProfileBlockIds`, and reply-status audit `statusToolCallSeenBeforePersonaMessage: true`.
- Next same-origin proxy returned the same message-level trace detail.
- Playwright browser smoke opened the completed chat session, clicked the message-level `Open Trace`, and verified the page showed:
  - `Persona Chat Message Trace`;
  - `Status before final response`;
  - `Saved replyStatus matches tool output`;
  - selected user message and Persona Agent reply;
  - profile block retrieval rows;
  - `assess_persona_reply_status` before `generate_persona_reply`;
  - final provider summary.
- Playwright also opened session-level trace detail and verified session metadata, message/tool/trace counts, reply-status proof, and ordered tool calls.
- Browser console showed only the existing `favicon.ico` 404 plus Next dev/HMR logs; no Trace Console or chat route error appeared.

## Drift Scan

- `TODO|FIXME|stub|placeholder|mock|fake|dummy`: matches were acceptable test mocks, test names asserting no fake reply, and the chat composer MUI `placeholder`.
- Trace-only write scan found only tests asserting `Rerun`, `Import transcript`, and `manual DTO` are absent.
- Broad API write scan also found pre-existing non-trace workspace/import/roles write proxies; no new Trace Console write route was added.
- DB write/profile-state scan over touched Trace Console implementation found only SELECT reads from existing tables.

## Remaining Risks For Phase 4

- Trace detail is now read-only and does not import chat transcripts; explicit transcript import remains Phase 4.
- Session-level detail currently renders the first trace proof panel for the session. It is sufficient for navigation/debugging, while per-turn precision is provided by message-level detail.
