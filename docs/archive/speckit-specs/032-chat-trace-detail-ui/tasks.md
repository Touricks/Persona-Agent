# Tasks: Persona Chat Trace Detail UI And Proxies

**Input**: Design documents from `specs/032-chat-trace-detail-ui/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/persona-chat-trace-detail.md`, `quickstart.md`

**Tests**: Required by the feature prompt. Add/update tests before or alongside implementation.

## Phase 1: Setup

**Purpose**: Confirm existing Trace Console contracts/routes and browser validation requirements.

- [X] T001 Read s3 prompt, Task 019/040/041/042 summaries, Trace Console architecture, and current Fastify/web Trace Console implementation
- [X] T002 [P] Attempt MUI MCP discovery and record fallback to local MUI patterns when unavailable
- [X] T003 [P] Inspect existing Trace Console contracts, repository, API routes, web trace client/view, and chat session component

---

## Phase 2: Foundational

**Purpose**: Add same-origin proxy and precise read-model foundation.

- [X] T004 [P] Add Next proxy tests for trace overview, chat session trace, chat message trace, and stable upstream 404 envelopes
- [X] T005 Implement same-origin Next proxies for `/api/workspaces/[workspaceId]/trace`, `/trace/chat/[sessionId]`, and `/trace/chat/[sessionId]/[userMessageId]`
- [X] T006 [P] Add repository/API tests proving message-level chat trace returns the selected user message and associated persona-agent reply
- [X] T007 Tighten `TraceConsoleRepository.getPersonaChatTrace()` message-level reads without adding writes or changing generation behavior
- [X] T008 Update `trace-console-client.ts` to use same-origin paths by default and add client tests
- [X] T009 Update module READMEs for changed `apps/web` and `packages/db` behavior

**Checkpoint**: Browser-facing trace reads no longer depend on hardcoded localhost and message-level read model is precise.

---

## Phase 3: User Story 1 - Message-Level Chat Trace Detail (Priority: P1)

**Goal**: A completed persona reply links to a read-only message-level Trace Console page proving the runtime chain.

**Independent Test**: Render a completed chat message and click/assert the `Open Trace` link points to `/trace/chat/:sessionId/:userMessageId`; render message trace detail and verify ordered tool calls and status equality.

- [X] T010 [P] Add `TraceConsoleChatDetailView` render tests for message-level detail, ordered tool calls, status equality, no write controls, and no manual DTO builder text
- [X] T011 Implement `TraceConsoleChatDetailView` message-level rendering for user message, persona reply, ids, tool calls, summaries, policy/prompt/schema fields, and proof chips
- [X] T012 Add App Router page `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]`
- [X] T013 Update `PersonaChatSessionPage` to show secondary `Open Trace` links for completed user-message response status evidence
- [X] T014 Update chat session render tests for message-level `Open Trace` link

**Checkpoint**: A user can open message-level trace from the chat UI.

---

## Phase 4: User Story 2 - Session-Level Chat Trace Detail (Priority: P2)

**Goal**: A session-level Trace Console page shows session metadata and audit summary.

**Independent Test**: Render session trace detail and verify metadata, counts, reply-status audit summary, and read-only UI.

- [X] T015 [P] Add session-level trace detail render tests
- [X] T016 Extend `TraceConsoleChatDetailView` for session-level metadata/counts/reply-status summary
- [X] T017 Add App Router page `/workspaces/[workspaceId]/trace/chat/[sessionId]`

**Checkpoint**: Session-level chat trace detail can be opened directly.

---

## Phase 5: User Story 3 - Trace Overview Links (Priority: P3)

**Goal**: Trace Console overview links chat session rows to session-level detail.

**Independent Test**: Render overview with chat sessions and assert detail links exist.

- [X] T018 Add overview render test for chat session detail links
- [X] T019 Update `TraceConsoleWorkspaceView` chat rows with read-only detail links

**Checkpoint**: Overview has navigable chat trace rows.

---

## Phase 6: Polish & Validation

**Purpose**: Complete Postman/versioned smoke docs, scans, browser validation, and task summary.

- [X] T020 Copy `docs/logs/postman/root.json` to `docs/logs/postman/version/{YYYYMMDDHHmm}-chat-trace-detail-ui.json` and add trace overview/session/message smoke cases
- [X] T021 Run read-only drift scans for TODO/mock/fake, write controls, manual DTO builders, secrets, raw provider/raw PersonaDocument exposure, and forbidden profile writes
- [X] T022 Run `npx -y pnpm@9.15.4 typecheck`, `npx -y pnpm@9.15.4 test`, `npx -y pnpm@9.15.4 lint`, and `git diff --check`
- [X] T023 Run browser/runtime smoke: completed chat reply -> Open Trace -> message trace detail -> session trace detail; record evidence
- [X] T024 Write task summary in `docs/logs/task_summary/043-chat-trace-detail-ui.md`
- [X] T025 Mark all completed tasks `[X]` in `specs/032-chat-trace-detail-ui/tasks.md`

---

## Dependencies & Execution Order

- Phase 1 blocks implementation.
- Phase 2 is foundational for all routes and UI tests.
- Phase 3 is MVP and should complete before session/overview polish.
- Phase 4 depends on the shared detail component from Phase 3.
- Phase 5 depends on proxy/client route helpers from Phase 2.
- Phase 6 validates the complete read-only slice.

## Parallel Opportunities

- T004, T006, T008, T010, T015, and T018 can be prepared in parallel.
- T005 and T007 can be implemented independently once tests define behavior.
- T012 and T017 are separate App Router files over the same detail component.

## Implementation Strategy

1. Fix same-origin proxy/client routing and read-model precision.
2. Implement message-level detail and chat-page link.
3. Implement session-level detail.
4. Add overview links.
5. Validate with automated tests, drift scans, and browser smoke.
