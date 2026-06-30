# Tasks: Fastify Product API Foundation

**Input**: Design documents from `specs/006-fastify-api-foundation/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`

**Tests**: Required by Task 6 acceptance: Fastify injection tests for system routes, Zod validation errors, OpenAPI export, and no `/test` route.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Phase 1: Setup

**Purpose**: Add API runtime dependencies and scripts.

- [X] T001 Add Fastify and Zod dependencies plus API scripts in `apps/api/package.json`
- [X] T002 Add root `api:check` script in `package.json`

---

## Phase 2: Foundational

**Purpose**: Create API test and error/helper surfaces before route implementation.

- [X] T003 Create failing API foundation tests in `apps/api/src/api.test.ts`
- [X] T004 Create typed API errors in `apps/api/src/errors.ts`
- [X] T005 Create OpenAPI helper surface in `apps/api/src/openapi.ts`
- [X] T006 Create Zod route helper surface in `apps/api/src/zod-route.ts`

**Checkpoint**: Tests should exist before app implementation and fail until the Fastify app/routes are implemented.

---

## Phase 3: User Story 1 - Start a Fastify Product API App (Priority: P1)

**Goal**: Provide a Fastify app factory and system health/readiness routes.

**Independent Test**: Fastify injection calls system routes without binding a port.

### Implementation for User Story 1

- [X] T007 [US1] Implement Fastify app factory in `apps/api/src/app.ts`
- [X] T008 [US1] Implement system routes in `apps/api/src/routes/system.ts`
- [X] T009 [US1] Add health/readiness assertions in `apps/api/src/api.test.ts`

**Checkpoint**: System routes return typed JSON responses.

---

## Phase 4: User Story 2 - Parse Routes Through Zod and Return Typed Errors (Priority: P1)

**Goal**: Enforce Zod parser authority and typed redacted API errors.

**Independent Test**: Invalid query input returns a stable validation envelope.

### Implementation for User Story 2

- [X] T010 [US2] Implement Zod route parsing in `apps/api/src/zod-route.ts`
- [X] T011 [US2] Implement Fastify error handler in `apps/api/src/errors.ts`
- [X] T012 [US2] Add validation/redaction assertions in `apps/api/src/api.test.ts`

**Checkpoint**: Invalid input and internal errors map to typed redacted responses.

---

## Phase 5: User Story 3 - Export OpenAPI Without Manual DTO Builders (Priority: P1)

**Goal**: Export OpenAPI JSON and avoid `/test` routes/manual DTO builders.

**Independent Test**: OpenAPI export includes registered routes and source scans find no `/test` route.

### Implementation for User Story 3

- [X] T013 [US3] Implement OpenAPI document builder in `apps/api/src/openapi.ts`
- [X] T014 [US3] Implement server entrypoint in `apps/api/src/server.ts`
- [X] T015 [US3] Export API public surface from `apps/api/src/index.ts`
- [X] T016 [US3] Add OpenAPI/no-test-route assertions in `apps/api/src/api.test.ts`
- [X] T017 [US3] Update `apps/api/README.md` with files, logic, dependencies, and consumers

**Checkpoint**: OpenAPI export and no-test-route checks pass.

---

## Phase 6: Polish & Validation

**Purpose**: Validate the full Task 6 slice and record completion.

- [X] T018 Run `pnpm install --frozen-lockfile`, `pnpm api:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
- [X] T019 Run scans for TODO/FIXME/stub/placeholder/mock/fake/dummy, `/test` routes, manual DTO builders, Hono/Express parallel API framework, and direct Redis/BullMQ usage in API code
- [X] T020 Write Task 6 summary in `docs/logs/task_summary/006-fastify-api-foundation.md`
- [X] T021 Commit Task 6 changes after validation passes

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 Setup has no dependencies.
- Phase 2 Foundational depends on Phase 1.
- User Story 1 depends on foundational test/helper files.
- User Story 2 depends on route helper and app error handler.
- User Story 3 depends on registered route metadata.
- Polish depends on all desired user stories being complete.

### User Story Dependencies

- **US1**: Can start after test surface exists.
- **US2**: Can start after basic app and route helper exist.
- **US3**: Can start after route definitions are stable.

### Parallel Opportunities

- Error helper and OpenAPI helper can be drafted in parallel.
- Server entrypoint and README can be updated after app exports stabilize.

## Implementation Strategy

### MVP First

1. Add Fastify/Zod dependencies and scripts.
2. Write failing injection tests.
3. Implement typed errors, Zod route helper, and OpenAPI helper.
4. Implement app factory and system routes.
5. Add server entrypoint, README, validation, and commit.
