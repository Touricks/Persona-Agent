# Tasks: Persona Chat Session Detail And Message API Skeleton

**Input**: Design documents from `specs/030-chat-session-message-api/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/persona-chat-message-api.md`, `quickstart.md`

**Tests**: Required by the feature spec and repo validation policy. Write or update focused tests before implementation in each story.

**Organization**: Tasks are grouped by user story so the session detail read surface and message send command can be validated independently.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm repo context, existing chat boundaries, and validation inputs before code changes.

- [X] T001 Verify current git state and active Spec Kit context in `.specify/feature.json`
- [X] T002 [P] Inspect existing chat contracts in `packages/contracts/src/chat.ts` and `packages/contracts/src/index.ts`
- [X] T003 [P] Inspect existing chat persistence in `packages/db/src/persona-chat-trace-repository.ts` and `packages/db/src/schema.ts`
- [X] T004 [P] Inspect existing Persona Chat API route/service wiring in `apps/api/src/routes/persona-chat.ts` and `apps/api/src/persona-chat-service.ts`
- [X] T005 [P] Inspect existing web chat page/client/routes in `apps/web/src/chat/`, `apps/web/app/workspaces/[workspaceId]/chat/page.tsx`, and `apps/web/app/api/workspaces/[workspaceId]/persona-chat/`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared DTOs and durable repository/service seams needed by both user stories.

**Critical**: No user story work should begin until contracts and persistence method shapes are established.

- [X] T006 Add Persona Chat session detail, message list, send request/response, response status, and outbox summary schemas in `packages/contracts/src/chat.ts`
- [X] T007 Export new Persona Chat contract types from `packages/contracts/src/index.ts`
- [X] T008 Add contract tests for new Persona Chat DTOs and invalid send payloads in `packages/contracts/src/contracts.test.ts`
- [X] T009 Add repository read/write tests for session detail, messages, response status, and outbox intent behavior in `packages/db/src/persona-chat-trace-repository.test.ts`
- [X] T010 Extend `PersonaChatTraceRepository` with session detail, message list, append-user-message-and-outbox, and response-status methods in `packages/db/src/persona-chat-trace-repository.ts`
- [X] T011 Update `packages/contracts/README.md` and `packages/db/README.md` for the new Persona Chat DTOs and repository behavior

**Checkpoint**: Contracts parse the public shape and DB repository can expose durable read/write methods without route or UI code.

---

## Phase 3: User Story 1 - Open A Durable Chat Session Page (Priority: P1) MVP

**Goal**: Users can start/open a durable chat session detail page with target/commit metadata, message list, empty state, and composer.

**Independent Test**: Start or seed a chat session, open `/workspaces/:workspaceId/chat/:sessionId`, and confirm the session metadata, empty messages state, and composer render without fake Persona Agent replies.

### Tests for User Story 1

- [X] T012 [P] [US1] Add API route/service tests for session list, session detail, and message list in `apps/api/src/api.test.ts`
- [X] T013 [P] [US1] Add web client tests for session detail and message list success/error parsing in `apps/web/src/chat/persona-chat-client.test.ts`
- [X] T014 [P] [US1] Add chat page render tests for `Open Chat`, session metadata, empty state, and no fake reply in `apps/web/src/chat/PersonaChatPage.test.tsx`

### Implementation for User Story 1

- [X] T015 [US1] Extend `PersonaChatService` with list sessions, get session detail, and list messages in `apps/api/src/persona-chat-service.ts`
- [X] T016 [US1] Add Fastify GET routes for sessions, session detail, and messages in `apps/api/src/routes/persona-chat.ts`
- [X] T017 [US1] Add same-origin Next proxy routes for session list/detail/messages under `apps/web/app/api/workspaces/[workspaceId]/persona-chat/sessions/`
- [X] T018 [US1] Extend web Persona Chat client with list sessions, get session detail, and list messages in `apps/web/src/chat/persona-chat-client.ts`
- [X] T019 [US1] Update start-session result UI to show `Open Chat` primary and `Open Trace` secondary in `apps/web/src/chat/PersonaChatPage.tsx`
- [X] T020 [US1] Create the session detail route page in `apps/web/app/workspaces/[workspaceId]/chat/[sessionId]/page.tsx`
- [X] T021 [US1] Implement session detail UI state, header, message list, empty state, and composer in `apps/web/src/chat/PersonaChatSessionPage.tsx`
- [X] T022 [US1] Update `apps/api/README.md` and `apps/web/README.md` for the session detail route and read APIs

**Checkpoint**: User Story 1 is independently functional before message send is implemented.

---

## Phase 4: User Story 2 - Send A User Message And Queue Reply Generation (Priority: P1)

**Goal**: Users can send one message; the API persists the user message and creates a durable `chat-response / generate_persona_chat_reply` outbox intent without fake replies.

**Independent Test**: POST a message to the session messages route, verify the user message persists, verify `queue_outbox` contains the chat-response intent, and verify no PersonaDocument/profile/source mutation occurs.

### Tests for User Story 2

- [X] T023 [P] [US2] Add API tests for send-message success, invalid message, inactive session, missing commit, and response-status in `apps/api/src/api.test.ts`
- [X] T024 [P] [US2] Add web client tests for send-message and response-status success/error envelopes in `apps/web/src/chat/persona-chat-client.test.ts`
- [X] T025 [P] [US2] Add session page interaction tests for sending, persisted user message, pending reply state, and no fake reply in `apps/web/src/chat/PersonaChatSessionPage.test.tsx`

### Implementation for User Story 2

- [X] T026 [US2] Extend `PersonaChatService` with send-message and response-status command/read methods in `apps/api/src/persona-chat-service.ts`
- [X] T027 [US2] Add Fastify POST message and GET response-status routes in `apps/api/src/routes/persona-chat.ts`
- [X] T028 [US2] Add same-origin Next proxy routes for send-message and response-status under `apps/web/app/api/workspaces/[workspaceId]/persona-chat/sessions/`
- [X] T029 [US2] Extend web Persona Chat client with send-message and response-status methods in `apps/web/src/chat/persona-chat-client.ts`
- [X] T030 [US2] Wire composer submit, request state, message refresh, and pending reply rendering in `apps/web/src/chat/PersonaChatSessionPage.tsx`
- [X] T031 [US2] Verify send-message does not write PersonaDocument, PersonaHead, profile build, source, or canonical source rows by assertions in `packages/db/src/persona-chat-trace-repository.test.ts` or `apps/api/src/api.test.ts`

**Checkpoint**: User Story 1 and User Story 2 both work without provider-backed replies or chat worker execution.

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, Postman smoke artifact, browser/API validation, and task summary.

- [X] T032 Copy `docs/logs/postman/root.json` to `docs/logs/postman/version/{YYYYMMDDHHmm}-chat-session-message-api.json` and add session/detail/message smoke cases to the copy
- [X] T033 [P] Update `docs/logs/postman/README.md` if the versioned collection inventory or workflow changed
- [X] T034 [P] Update `docs/persona_memory_v10/architecture/14-chat-session-message-api.md` if implementation choices changed during coding
- [X] T035 [P] Write task summary in `docs/logs/task_summary/041-chat-session-message-api.md`
- [X] T036 Run `npx -y pnpm@9.15.4 typecheck`
- [X] T037 Run `npx -y pnpm@9.15.4 test`
- [X] T038 Run `npx -y pnpm@9.15.4 lint`
- [X] T039 Run `npx -y pnpm@9.15.4 web:check`
- [X] T040 Run `git diff --check`
- [X] T041 Run implementation drift scan for `TODO|FIXME|stub|placeholder|mock|fake|dummy` in touched implementation files and explain any test-only boundary mocks
- [X] T042 Perform browser or Playwright smoke for `/workspaces/:workspaceId/chat` to start/open a session and send one message, or document the blocker/fallback evidence

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup completion and blocks all user story work.
- **User Story 1 (Phase 3)**: Depends on Foundational; provides the MVP session detail page.
- **User Story 2 (Phase 4)**: Depends on Foundational and integrates with US1 page/client code.
- **Polish (Phase 5)**: Depends on both user stories being complete.

### User Story Dependencies

- **US1**: Can start after Phase 2 and can be validated independently with a seeded session.
- **US2**: Can start after Phase 2, but page integration tasks depend on the US1 session detail component.

### Parallel Opportunities

- T002-T005 can run in parallel during setup.
- T012-T014 can run in parallel after foundational contracts/repository work.
- T023-T025 can run in parallel after foundational contracts/repository work.
- T033-T035 can run in parallel after implementation choices settle.

## Implementation Strategy

### MVP First

1. Complete Setup and Foundational phases.
2. Implement US1 to provide a durable session detail page without message send.
3. Validate US1 via API tests and page render tests.
4. Implement US2 to persist user messages and queue response intent.
5. Validate that no provider/worker/profile behavior was added.

### Guardrails

- Do not implement provider-backed Persona Agent replies in s1.
- Do not start or wire the `chat-response` worker in s1.
- Do not update PersonaDocument, PersonaHead, profile build, source, or canonical source state from ordinary chat.
- Do not edit `docs/logs/postman/root.json`; copy it before adding feature smoke cases.
