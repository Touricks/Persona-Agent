---
type: feat
scope: web
layers: [web]
status: completed
date: 2026-07-01
---

# Task 049 Summary: UI Migration Phase 5 Persona Chat And Explicit Chat Transcript Import

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s6.md`.

This task replaces the Persona Chat landing and session-detail visual composition with a target-state Observatory-style chat surface while preserving Product API, repository, worker, and Postgres-backed truth. It does not add browser-local product truth, feature flags, alternate legacy routes, placeholder product state, or prototype DOM/CSS/local mutation logic from `docs/reference/UI_design/`.

## Source Gate

- `pwd`: `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`
- Branch: `0630_v10_s2`
- Required source packages were present: `docs/reference/UI_design/`, `docs/core/`, `docs/persona_memory_v10/product/`, and `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s6.md`.
- App stack matched the PersonaMemory v10 repository shape: `apps/web`, `apps/api`, `apps/worker`, `packages/contracts`, `packages/db`, `packages/persona-core`, and `packages/deepagent-runtime`.

## Persona Chat Landing

- Kept `/workspaces/:workspaceId/chat` as the active chat landing route and replaced the active-target-only page with target cards plus durable session history.
- Loaded session history from `GET /api/workspaces/:workspaceId/persona-chat/sessions` through the existing contract-backed client.
- Kept target cards backed by the Profile Preview read model and showed active version labels instead of visible raw commit ids.
- Kept session start gated by active target PersonaDocument availability and reused the existing Product API session start route.

## Persona Chat Session

- Kept `/workspaces/:workspaceId/chat/:sessionId` as the active session route and replaced the old ID-heavy layout with a split thread and memory/status surface.
- Loaded session detail, message list, response statuses, role owner candidates, and read-only Trace Console status proof from existing API clients.
- Added browser polling while user-message response status is pending. Polling reloads Product API-backed session state and does not synthesize browser-local Persona Agent replies.
- Rendered persisted user messages, pending/failed/completed response states, and worker-persisted Persona Agent replies.
- Displayed backend/tool-produced reply status chips for `answered`, `needs_clarification`, and `insufficient_profile`; the final response schema remains non-owning for `replyStatus`.
- Rendered compact Trace Console proof for status-before-final ordering, saved status matching tool output, ProfileBlock count, and profile-read tool-call count without exposing raw ProfileBlock or commit ids.
- Kept message free text only in the chat composer. Workspace, target, session, profile version, status, trace, and import state come from Product API/read models.

## Explicit Chat Transcript Import

- Kept explicit user confirmation before calling `POST /api/workspaces/:workspaceId/chat-transcript-imports`.
- Updated policy copy to state that ordinary chat does not update memory automatically, imported user messages may update the selected user-owned profile and user-owned RelationshipMemory, Persona Agent messages are context only, and import enters the source/Profile Build workflow.
- Kept memory owner selection data-backed through workspace roles and excluded the simulated Persona Agent target role for the current session.
- Updated import success display to show source kind, queued Profile Build state, transcript message count, import policy, and links without rendering raw source document ids or profile build run ids as user-facing metadata.

## Postman

Created `docs/logs/postman/version/202607012301-ui-migration-phase5-chat-import.json` by copying `docs/logs/postman/root.json`.

The versioned collection adds Persona Chat session list/detail, message list/send, response-status, chat trace detail, explicit transcript import success/idempotency, and missing-session typed error cases. It uses generic collection variables and stores no provider keys, bearer tokens, DB URLs, Redis URLs, raw source text, or private runtime data. `newman` was not installed locally, so validation used JSON parsing plus direct API smoke.

## Tests

- TDD/focused tests:
  - `npx -y pnpm@9.15.4 --filter @persona-memory/web exec vitest run src/chat/PersonaChatPage.test.tsx src/chat/PersonaChatSessionPage.test.tsx src/chat/persona-chat-client.test.ts`: pass, 21 tests.
- Full validation:
  - `npx -y pnpm@9.15.4 typecheck`: pass.
  - `npx -y pnpm@9.15.4 test`: pass, 44 files and 267 tests.
  - `npx -y pnpm@9.15.4 lint`: pass.
  - `npx -y pnpm@9.15.4 web:check`: pass.
  - `git diff --check`: pass.
  - `jq empty docs/logs/postman/version/202607012301-ui-migration-phase5-chat-import.json`: pass.

## Runtime Smoke

- Provider gate:
  - `.env.local` contained `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` without printing the secret value.
  - `npx -y pnpm@9.15.4 local:provider:check`: pass, provider returned HTTP 200 and status `completed`.
- Local runtime:
  - `npx -y pnpm@9.15.4 local:test:restart`: pass; Docker dependencies, API, Web, and Worker restarted.
  - `GET http://127.0.0.1:8787/api/system/health?verbose=false`: returned 200.
  - `GET http://127.0.0.1:3000/api/workspaces`: returned the local test workspace.
- Browser smoke:
  - In-app browser loaded `/workspaces/:workspaceId/chat`.
  - Verified target cards, active profile/version status, durable session history, no fake Persona Agent card, and no visible raw commit ids.
  - Opened a real session at `/workspaces/:workspaceId/chat/:sessionId`.
  - Verified split thread and memory context layout, composer, Trace links, reply-status proof empty state, and no visible raw commit/ProfileBlock/source/build ids.
  - Sent one user message through the UI and verified durable pending state, import policy/action visibility, and no browser-generated Persona Agent reply.
  - Worker completed the reply through the provider-backed chain; browser showed persisted Persona Agent reply, `answered` status chip, completed response status, status-before-final proof, saved-status match proof, ProfileBlock count, and no console errors.
  - Opened the import confirmation dialog and verified policy copy; canceled without confirming import.
  - Checked mobile viewport `390x844`; session page had no horizontal overflow and preserved thread/memory/import content.
- Direct Product API smoke:
  - Session list returned 200 with 11 sessions.
  - Session detail returned 200 with active commit number 2.
  - Message list returned 200 with the smoke user message and worker reply.
  - Response status returned 200 `completed` with trace id.
  - Chat trace detail returned 200 with two messages, one trace, and one status tool call.

## Drift Scan

- `rg -n "replyStatus|PersonaReplyStatus|assess_persona_reply_status" apps packages -g '*.ts' -g '*.tsx'`: expected hits in contracts, DB repositories, DeepAgent runtime, worker/API tests, Trace Console, and the Phase 5 chat UI/tests.
- `rg -n "PersonaDocument|persona_documents|raw profile|rawProfile|DB row" apps/web/src/chat packages/deepagent-runtime packages/contracts -g '*.ts' -g '*.tsx' || true`: expected DTO/test/Profile Preview availability wording; no raw PersonaDocument DB rows are rendered by chat UI.
- `rg -n "chat-transcript-import|agent_chat_transcript|persona_agent|ordinary chat|long-term memory" apps packages docs/core docs/persona_memory_v10 -i`: expected chat import route/repository/worker/docs hits and policy text; ordinary chat remains non-writing for long-term memory.
- `rg -n "mock|fake|dummy|placeholder" apps packages -g '*.ts' -g '*.tsx' -i`: expected test-only fetch/provider boundary mocks/fakes; no Phase 5 implementation file adds mock/fake/dummy/placeholder product state.
- Narrow chat implementation scan for `TODO|FIXME|stub|placeholder|mock|fake|dummy`: no implementation hits outside tests.

## Current UI Decommission

- The old Persona Chat landing composition that only showed target discovery/start state is retired in favor of target-state target cards plus durable session history.
- The old Persona Chat session visual composition with visible session/default commit metadata and separate old import panel is retired in favor of a split thread plus memory/status panel.
- Existing data logic and clients were reused and extended: Profile Preview read model, Persona Chat session/message/status clients, Trace Console chat detail client, workspace roles client, and explicit transcript import client.
- No parallel old/new route, feature flag, query mode, hidden legacy state, or alternate rendered UI was introduced.
- No old visual component remains rendered as an alternate Persona Chat UI.
- No temporary coexistence is required for Phase 5.

## Remaining Risks

- The Postman collection was JSON-validated and covered by direct API smoke, but not run through Newman because `newman` is not installed in this checkout.
- The local browser smoke created one durable chat message and one provider-backed Persona Agent reply in the existing test workspace.
