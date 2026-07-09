# Tasks: Persona Chat Trace Persistence

**Input**: Design documents from `specs/017-persona-chat-trace-persistence/`

## Phase 1: Setup

- [x] T001 Create `specs/017-persona-chat-trace-persistence/spec.md`
- [x] T002 Create `specs/017-persona-chat-trace-persistence/plan.md`
- [x] T003 Create `specs/017-persona-chat-trace-persistence/data-model.md`
- [x] T004 Confirm Task 17 is provider-free DB persistence work

## Phase 2: Contracts

- [x] T005 Add Persona Chat session and tool-call schemas in `packages/contracts/src/chat.ts`
- [x] T006 Add parser and ownership coverage

## Phase 3: Persistence

- [x] T007 Add Persona Chat trace repository in `packages/db/src`
- [x] T008 Add transaction tests for successful chat turn persistence
- [x] T009 Add mismatch/missing status rollback tests

## Phase 4: Docs and Validation

- [x] T010 Update touched READMEs and package metadata
- [x] T011 Add task summary at `docs/logs/task_summary/017-persona-chat-trace-persistence.md`
- [x] T012 Run scans for provider calls, forbidden profile/source writes, `/test`, manual DTO builders, and markers
- [x] T013 Run `pnpm contracts:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
