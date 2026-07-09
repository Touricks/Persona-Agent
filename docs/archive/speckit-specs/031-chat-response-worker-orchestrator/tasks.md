# Tasks: Persona Chat Response Worker Orchestrator

**Input**: Design documents from `specs/031-chat-response-worker-orchestrator/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/persona-chat-response-worker.md`, `quickstart.md`

**Tests**: Required by the feature prompt. Write/update targeted tests before or alongside implementation.

**Organization**: Tasks are grouped by independently testable user story.

## Phase 1: Setup

**Purpose**: Validate provider readiness and current runtime context before provider-backed implementation.

- [X] T001 Inspect `.env.local` provider key presence without printing secrets and run `npx -y pnpm@9.15.4 local:provider:check`
- [X] T002 [P] Read relevant Responses API references in `docs/reference/responseAPI_example/POST.md` and `docs/reference/responseAPI_example/json_schema/post.md`
- [X] T003 [P] Inspect existing chat contracts, queue contracts, worker runtime, and repository methods in `packages/contracts/src`, `apps/worker/src`, and `packages/db/src`

---

## Phase 2: Foundational

**Purpose**: Add reusable contracts/provider/repository boundaries that all user stories depend on.

- [X] T004 [P] Add or verify chat response job/final reply contracts in `packages/contracts/src/chat.ts` and `packages/contracts/src/queue.ts`
- [X] T005 [P] Add Persona Chat final reply provider boundary tests in `apps/worker/src/persona-chat-reply-provider.test.ts`
- [X] T006 Implement `ResponsesPersonaChatReplyProvider` in `apps/worker/src/persona-chat-reply-provider.ts`
- [X] T007 [P] Add existing-user-message reply persistence/idempotency tests in `packages/db/src/persona-chat-trace-repository.test.ts`
- [X] T008 Implement existing-user-message reply persistence/idempotency methods in `packages/db/src/persona-chat-trace-repository.ts`
- [X] T009 Update module READMEs for foundational files in `apps/worker/README.md`, `packages/contracts/README.md`, and `packages/db/README.md`

**Checkpoint**: Provider and persistence boundaries are independently testable.

---

## Phase 3: User Story 1 - Queued Chat Message Receives One Persona Reply (Priority: P1) MVP

**Goal**: A queued user message creates exactly one durable persona reply with trace/tool-call evidence.

**Independent Test**: Process one job through the orchestrator with injected provider and assert one reply plus one trace.

- [X] T010 [P] [US1] Add orchestrator success/idempotency tests in `packages/deepagent-runtime/src/persona-chat-orchestrator.test.ts`
- [X] T011 [US1] Implement `PersonaChatOrchestrator.generateReply()` in `packages/deepagent-runtime/src/index.ts`
- [X] T012 [US1] Persist profile read, reply-status, final provider tool calls, and chat trace through repository methods in `packages/db/src/persona-chat-trace-repository.ts`
- [X] T013 [US1] Add frontend regression test for pending-to-completed refresh behavior in `apps/web/src/chat/PersonaChatSessionPage.test.tsx`
- [X] T014 [US1] Update `packages/deepagent-runtime/README.md` and `apps/web/README.md`

**Checkpoint**: The orchestrator can complete a reply without worker startup.

---

## Phase 4: User Story 2 - Status Policy Is Locked Before Final Generation (Priority: P2)

**Goal**: Reply status remains backend-owned, ordered after retrieval and before final provider generation.

**Independent Test**: Sufficient, ambiguous, and missing-profile tests prove locked status and schema exclusion.

- [X] T015 [P] [US2] Add policy ordering/schema tests in `packages/deepagent-runtime/src/persona-chat-orchestrator.test.ts`
- [X] T016 [US2] Enforce final reply validation against locked status in `packages/deepagent-runtime/src/index.ts`
- [X] T017 [US2] Add provider schema rejection tests in `apps/worker/src/persona-chat-reply-provider.test.ts`
- [X] T018 [US2] Ensure final provider output cannot author replyStatus or backend ids in `packages/contracts/src/chat.ts`

**Checkpoint**: Final output cannot overwrite reply status.

---

## Phase 5: User Story 3 - Worker Runtime Starts and Classifies Failures (Priority: P3)

**Goal**: Dev worker starts `chat-response`, parses payloads, calls the orchestrator, and classifies failures.

**Independent Test**: Worker runtime tests prove registration, payload parsing, worker_runs, retryable provider failure, and final validation failure.

- [X] T019 [P] [US3] Add chat-response handler tests in `apps/worker/src/queue-runtime.test.ts`
- [X] T020 [US3] Implement `apps/worker/src/chat-response-handler.ts`
- [X] T021 [US3] Wire `chat-response` queue startup in `apps/worker/src/dev-worker.ts`
- [X] T022 [US3] Map provider/dependency/validation/invariant errors using `apps/worker/src/errors.ts` and `apps/worker/src/worker-runtime.ts`
- [X] T023 [US3] Update `apps/worker/README.md` with chat-response worker inventory and dependencies

**Checkpoint**: Runtime worker can process chat-response jobs.

---

## Phase 6: Polish & Validation

**Purpose**: Complete docs, Postman workflow coverage, scans, and task summary.

- [X] T024 Copy `docs/logs/postman/root.json` to `docs/logs/postman/version/{YYYYMMDDHHmm}-chat-response-worker.json` and add chat send/read/status smoke cases for worker-completed replies
- [X] T025 Write task summary in `docs/logs/task_summary/042-chat-response-worker-orchestrator.md`
- [X] T026 Run drift scans for `TODO|FIXME|stub|placeholder|mock|fake|dummy`, provider secret exposure, and forbidden chat profile writes over touched implementation files
- [X] T027 Run `npx -y pnpm@9.15.4 typecheck`, `npx -y pnpm@9.15.4 test`, `npx -y pnpm@9.15.4 lint`, and `git diff --check`
- [X] T028 Run browser/runtime smoke for a chat message if local services are available and record evidence in the final report
- [X] T029 Mark all completed tasks `[X]` in `specs/031-chat-response-worker-orchestrator/tasks.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 setup gates provider-backed implementation.
- Phase 2 foundational contracts/provider/repository methods block all user stories.
- Phase 3 is the MVP and must complete before worker startup is useful.
- Phase 4 hardens policy and schema invariants around the MVP.
- Phase 5 wires the runtime queue after the orchestrator exists.
- Phase 6 validates and documents the completed slice.

### User Story Dependencies

- **US1 (P1)**: depends on Phase 2.
- **US2 (P2)**: depends on Phase 2 and integrates with US1 orchestrator.
- **US3 (P3)**: depends on US1 orchestrator and Phase 2 provider/repository boundaries.

### Parallel Opportunities

- T002 and T003 can run in parallel.
- T004, T005, and T007 can run in parallel.
- T010, T013, and T015 can be prepared in parallel once Phase 2 is understood.
- T019 can be prepared while US1/US2 finish, but implementation waits for the orchestrator boundary.

## Implementation Strategy

1. Finish provider preflight and docs/reference review.
2. Add repository/provider tests and implementation.
3. Implement orchestrator with injected provider and repository boundaries.
4. Wire worker startup and handler.
5. Validate, update README/Postman/task summary, and run smoke.
