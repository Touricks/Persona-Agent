# Tasks: Postman, Persona Chat Entry, and Local Model Call Traces

**Input**: Design documents from `specs/029-postman-chat-trace-observability/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`

**Tests**: Required by feature spec and repo validation policy.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm required preflight and pin current feature context.

- [X] T001 Verify provider/reference preflight for this slice using `.env.local`, `docs/reference/responseAPI_example/POST.md`, and `npx -y pnpm@9.15.4 local:provider:check`
- [X] T002 [P] Record the current implementation plan pointer in `AGENTS.md` through the Spec Kit agent-context hook

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared contracts and route inventory that block user-story work.

- [X] T003 Add Persona Chat session start request/response schemas and tests in `packages/contracts/src/chat.ts` and `packages/contracts/src/contracts.test.ts`
- [X] T004 Update contract exports and inventory docs in `packages/contracts/src/index.ts` and `packages/contracts/README.md`

**Checkpoint**: Foundation ready - user story implementation can now proceed.

---

## Phase 3: User Story 1 - Start A Persona Chat Session From Active Profile Instances (Priority: P1) 🎯 MVP

**Goal**: Users can open `/workspaces/:workspaceId/chat`, find target roles with active PersonaDocuments, and start a durable chat session.

**Independent Test**: Seed a workspace with a target role and active PersonaDocument, then verify the chat page lists the target and session start returns a durable `chat_session_*` id.

### Tests for User Story 1

- [X] T005 [P] [US1] Add Product API tests for Persona Chat session start success, no-active-profile rejection, dependency-missing behavior, and OpenAPI route exposure in `apps/api/src/api.test.ts`
- [X] T006 [P] [US1] Add web client tests for session start request parsing and API error mapping in `apps/web/src/chat/persona-chat-client.test.ts`
- [X] T007 [P] [US1] Add web render tests for active target, no-target, no-active-document, and started-session states in `apps/web/src/chat/PersonaChatPage.test.tsx`

### Implementation for User Story 1

- [X] T008 [US1] Implement `PersonaChatService` in `apps/api/src/persona-chat-service.ts` using `ProfilePreviewRepository` and `PersonaChatTraceRepository`
- [X] T009 [US1] Register `POST /api/workspaces/:workspaceId/persona-chat/sessions` in `apps/api/src/routes/persona-chat.ts`, `apps/api/src/app.ts`, and `apps/api/src/runtime-services.ts`
- [X] T010 [US1] Add same-origin Next proxy route in `apps/web/app/api/workspaces/[workspaceId]/persona-chat/sessions/route.ts`
- [X] T011 [US1] Implement contract-backed web client in `apps/web/src/chat/persona-chat-client.ts`
- [X] T012 [US1] Replace the static Chat shell with data-backed `apps/web/src/chat/PersonaChatPage.tsx` and update `apps/web/app/workspaces/[workspaceId]/chat/page.tsx`
- [X] T013 [US1] Update module inventories and behavior notes in `apps/api/README.md` and `apps/web/README.md`

**Checkpoint**: Persona Chat discovery and session start work without implementing final reply generation.

---

## Phase 4: User Story 2 - Inspect External Model Calls In Local JSONL (Priority: P1)

**Goal**: Developers can enable local JSONL model-call traces for external Responses API calls without changing product truth.

**Independent Test**: Enable local trace in a temp workspace, call the provider through a fake fetch boundary in tests, and verify one JSONL line records request/response/latency/status while redacting secrets.

### Tests for User Story 2

- [X] T014 [P] [US2] Add local model call trace writer tests for disabled, enabled success, enabled failure, directory creation, and secret redaction in `apps/worker/src/local-model-call-trace.test.ts`
- [X] T015 [P] [US2] Add provider boundary tests for JSONL emission around Responses API success and HTTP failure in `apps/worker/src/profile-extraction-provider.test.ts`

### Implementation for User Story 2

- [X] T016 [US2] Implement opt-in JSONL trace writer and config loader in `apps/worker/src/local-model-call-trace.ts`
- [X] T017 [US2] Wire `apps/worker/src/profile-extraction-provider.ts` to append best-effort local trace entries around external Responses API calls without logging `TEXT_API_KEY`
- [X] T018 [US2] Pass provider surface/prompt/schema metadata from `apps/worker/src/profile-extraction-service.ts` into provider requests for local trace records
- [X] T019 [US2] Update worker inventory and behavior notes in `apps/worker/README.md`

**Checkpoint**: Local JSONL trace can be enabled for provider debugging and remains disabled by default.

---

## Phase 5: User Story 3 - Exercise The Main Backend Flow From Postman (Priority: P2)

**Goal**: Developers can run the current main backend flow from a checked-in Postman collection.

**Independent Test**: Import the collection, set `baseUrl`, and verify the JSON document contains ordered requests and variable handoff scripts.

### Tests for User Story 3

- [X] T020 [P] [US3] Validate Postman collection JSON structure with a local Node JSON parse command after writing `docs/logs/postman/persona-memory-main-flow.postman_collection.json`

### Implementation for User Story 3

- [X] T021 [US3] Add Postman collection for system, workspace, import, roles/binding, profile build, preview, Persona Chat session, and trace routes in `docs/logs/postman/persona-memory-main-flow.postman_collection.json`
- [X] T022 [US3] Add Postman run instructions and variable notes in `docs/logs/postman/README.md`

**Checkpoint**: Postman artifact is importable and does not include secrets or runtime-local ids.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, validation, drift scans, and completion report.

- [X] T023 Update task summary in `docs/logs/task_summary/040-postman-chat-trace-observability.md`
- [X] T024 Run required validation: `npx -y pnpm@9.15.4 local:provider:check`, `npx -y pnpm@9.15.4 typecheck`, `npx -y pnpm@9.15.4 test`, `npx -y pnpm@9.15.4 lint`, `npx -y pnpm@9.15.4 web:check`, and `git diff --check`
- [X] T025 Run implementation drift scans for `TODO|FIXME|stub|placeholder|mock|fake|dummy`, `/test`, provider secrets, and local JSONL trace redaction across changed `apps/`, `packages/`, and `docs/` files
- [X] T026 Mark all completed tasks as `[X]` in `specs/029-postman-chat-trace-observability/tasks.md`
- [X] T027 Commit the completed slice after validation passes

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on setup completion; blocks user stories.
- **User Story 1 (Phase 3)**: Depends on contracts from Phase 2.
- **User Story 2 (Phase 4)**: Depends on provider/reference preflight from Phase 1; can run after Phase 2.
- **User Story 3 (Phase 5)**: Can run after API route decisions from US1 are stable.
- **Polish (Phase 6)**: Depends on all selected stories.

### Parallel Opportunities

- T002 can run in parallel with T001 after the plan exists.
- T005, T006, and T007 can be authored in parallel because they cover API, web client, and render tests.
- T014 and T015 can be authored in parallel because trace writer and provider boundary tests are separate files.
- T020 can run after T021 writes the collection.

## Implementation Strategy

### MVP First

1. Complete Phase 1 and Phase 2.
2. Complete User Story 1 so Persona Chat is no longer a static shell.
3. Validate US1 independently through API and web tests.

### Incremental Delivery

1. Add local provider JSONL trace after Chat session start is working.
2. Add Postman collection once route names and request/response contracts are stable.
3. Run full validation and commit.
