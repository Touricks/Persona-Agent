# Tasks: Persona Chat Transcript Import Runtime And UI

**Input**: Design documents from `/specs/033-chat-transcript-import-runtime-ui/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Required by the s4 prompt for backend runtime injection, route behavior, worker/import policy, frontend import action, and Trace Console read-only boundary.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Phase 1: Setup

**Purpose**: Confirm existing imports and policy boundaries before code changes.

- [X] T001 Read current agent chat import API/repository/worker files in `apps/api/src`, `packages/db/src`, and `apps/worker/src`
- [X] T002 [P] Read current chat session UI/client files in `apps/web/src/chat`
- [X] T003 [P] Read current Trace Console UI files in `apps/web/src/trace`

---

## Phase 2: Foundational

**Purpose**: Runtime injection and duplicate-import persistence behavior block the user-visible import action.

- [X] T004 [P] Add API runtime DI test coverage in `apps/api/src/api.test.ts`
- [X] T005 [P] Add duplicate import/idempotency repository test coverage in `packages/db/src/agent-chat-transcript-import-repository.test.ts`
- [X] T006 Add `AgentChatTranscriptImportRepository`/`AgentChatTranscriptImportService` runtime construction in `apps/api/src/runtime-services.ts`
- [X] T007 Pass `agentChatTranscriptImportService` into the runtime Fastify app in `apps/api/src/server.ts`
- [X] T008 Implement duplicate-session import idempotency in `packages/db/src/agent-chat-transcript-import-repository.ts`

**Checkpoint**: Product API runtime no longer returns `API_DEPENDENCY_MISSING`, and duplicate import does not create silent duplicate product truth.

---

## Phase 3: User Story 1 - Import A Completed Chat Explicitly (Priority: P1) MVP

**Goal**: A user can import a non-empty chat session from the chat page through a deliberate confirmation flow.

**Independent Test**: Render a non-empty chat session, open confirmation, confirm import, and verify source/profile-build result UI.

### Tests for User Story 1

- [X] T009 [P] [US1] Add chat import client tests in `apps/web/src/chat/persona-chat-client.test.ts`
- [X] T010 [P] [US1] Add chat session import UI tests in `apps/web/src/chat/PersonaChatSessionPage.test.tsx`

### Implementation for User Story 1

- [X] T011 [US1] Add same-origin chat transcript import Next proxy in `apps/web/app/api/workspaces/[workspaceId]/chat-transcript-imports/route.ts`
- [X] T012 [US1] Add chat transcript import client function and path builder in `apps/web/src/chat/persona-chat-client.ts`
- [X] T013 [US1] Add explicit import action, confirmation dialog, API call, success state, and error state in `apps/web/src/chat/PersonaChatSessionPage.tsx`

**Checkpoint**: Chat session page supports explicit import and does not auto-import after reply generation.

---

## Phase 4: User Story 2 - Runtime Route Works In The Real Server (Priority: P2)

**Goal**: The real local API runtime injects `AgentChatTranscriptImportService` and readiness exposes it.

**Independent Test**: Restart runtime and POST to `/api/workspaces/:workspaceId/chat-transcript-imports`; response is a domain success/error, not `API_DEPENDENCY_MISSING`.

### Tests for User Story 2

- [X] T014 [P] [US2] Add route dependency-present and readiness assertions in `apps/api/src/api.test.ts`
- [X] T015 [P] [US2] Add worker/import policy regression assertions in `apps/worker/src/queue-runtime.test.ts`

### Implementation for User Story 2

- [X] T016 [US2] Update API readiness dependency list in `apps/api/src/runtime-services.ts`
- [X] T017 [US2] Verify existing worker handler remains repository-only and no direct PersonaDocument writes are introduced in `apps/worker/src/agent-chat-transcript-import-handler.ts`

**Checkpoint**: Real runtime route is wired and worker/import policy remains intact.

---

## Phase 5: User Story 3 - Trace Console Remains Read-Only (Priority: P3)

**Goal**: Trace Console can observe imported state but never exposes an import write action.

**Independent Test**: Render Trace Console overview/detail components and verify import write strings/actions are absent.

### Tests for User Story 3

- [X] T018 [P] [US3] Add Trace Console read-only regression assertions in `apps/web/src/trace/TraceConsoleChatDetailView.test.tsx`
- [X] T019 [P] [US3] Add chat session UI assertion that import action is absent for empty sessions in `apps/web/src/chat/PersonaChatSessionPage.test.tsx`

### Implementation for User Story 3

- [X] T020 [US3] Confirm Trace Console components in `apps/web/src/trace` remain read-only with no import write controls

**Checkpoint**: Trace Console remains an audit-only surface.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, Postman, validation, smoke, and task summary.

- [X] T021 [P] Update module READMEs in `apps/api/README.md`, `apps/web/README.md`, and `packages/db/README.md`
- [X] T022 [P] Create versioned Postman collection in `docs/logs/postman/version/202607011950-chat-transcript-import-runtime-ui.json`
- [X] T023 Run targeted tests for API, DB, worker, and web chat/trace files
- [X] T024 Run `npx -y pnpm@9.15.4 typecheck`
- [X] T025 Run `npx -y pnpm@9.15.4 test`
- [X] T026 Run `npx -y pnpm@9.15.4 lint`
- [X] T027 Run `git diff --check`
- [X] T028 Run drift scans for mock/fake/TODO and forbidden chat memory writes in touched implementation files
- [X] T029 Run browser/API smoke for explicit chat transcript import through local runtime
- [X] T030 Write task summary in `docs/logs/task_summary/044-chat-transcript-import-runtime-ui.md`
- [X] T031 Commit validated s4 changes to git

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup and blocks all user-visible work.
- **US1 (Phase 3)**: Depends on Foundational.
- **US2 (Phase 4)**: Depends on Foundational and can be validated alongside US1.
- **US3 (Phase 5)**: Depends on US1/US2 surfaces being known.
- **Polish (Phase 6)**: Depends on selected user stories being complete.

### User Story Dependencies

- **User Story 1 (P1)**: Requires runtime/import client path but is independently testable with mocked fetch and static render.
- **User Story 2 (P2)**: Shares runtime files with foundational tasks and validates real server wiring.
- **User Story 3 (P3)**: Depends on confirming the import action exists only in chat session UI.

### Parallel Opportunities

- T002/T003 can run in parallel with code inspection.
- T004/T005 can be written in parallel.
- T009/T010 can be written in parallel.
- T014/T015 can be written in parallel.
- README and Postman updates can be done after implementation.

## Implementation Strategy

1. Complete runtime and repository idempotency first.
2. Add web proxy/client/UI confirmation flow.
3. Preserve Trace Console read-only behavior with regression tests.
4. Run full validation and browser/API smoke.
5. Write summary and commit only after validation passes.
