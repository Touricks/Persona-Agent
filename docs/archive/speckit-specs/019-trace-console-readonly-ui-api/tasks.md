# Tasks: Trace Console Read-Only UI/API

**Input**: Design documents from `specs/019-trace-console-readonly-ui-api/`

## Phase 1: Setup

- [x] T001 Create `specs/019-trace-console-readonly-ui-api/spec.md`
- [x] T002 Create `specs/019-trace-console-readonly-ui-api/plan.md`
- [x] T003 Create `specs/019-trace-console-readonly-ui-api/data-model.md`
- [x] T004 Attempt MUI MCP discovery and document fallback to local patterns

## Phase 2: Contracts and DB

- [x] T005 Add Trace Console schemas in `packages/contracts/src`
- [x] T006 Add read-only Trace Console repository in `packages/db/src`
- [x] T007 Add DB tests for overview, profile-build detail, chat detail, and no-write behavior

## Phase 3: API and Web

- [x] T008 Add API service and GET routes for Trace Console reads
- [x] T009 Add API tests for read-only trace routes and OpenAPI export
- [x] T010 Add MUI Trace Console route/page backed by Product API reads
- [x] T011 Add web build coverage and update shell navigation

## Phase 4: Docs and Validation

- [x] T012 Update touched READMEs and package metadata
- [x] T013 Add task summary at `docs/logs/task_summary/019-trace-console-readonly-ui-api.md`
- [x] T014 Run marker, write-route, write-SQL, `/test`, and manual DTO scans
- [x] T015 Run `pnpm contracts:check`, `pnpm db:check`, `pnpm api:check`, `pnpm web:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
