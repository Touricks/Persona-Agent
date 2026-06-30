# Tasks: Persona Chat Profile Read Tools

**Input**: Design documents from `specs/015-persona-chat-profile-read-tools/`

## Phase 1: Setup

- [x] T001 Create `specs/015-persona-chat-profile-read-tools/spec.md`
- [x] T002 Create `specs/015-persona-chat-profile-read-tools/plan.md`
- [x] T003 Create `specs/015-persona-chat-profile-read-tools/data-model.md`
- [x] T004 Confirm Task 15 is provider-free read-tool work

## Phase 2: Contracts and Registry

- [x] T005 Add profile read tool input/output schemas in `packages/contracts/src/chat.ts`
- [x] T006 Add contract parser and ownership coverage
- [x] T007 Align provider-surface profile read output parser refs with the contract output wrapper

## Phase 3: Persistence and Runtime

- [x] T008 Add Postgres profile read repository methods returning string block wrappers
- [x] T009 Add DeepAgent runtime read-tool bindings for registered profile read surfaces
- [x] T010 Add tests for string outputs, active-head lookup, relationship/topic lookup, and runtime binding

## Phase 4: Docs and Validation

- [x] T011 Update touched READMEs and package metadata
- [x] T012 Add task summary at `docs/logs/task_summary/015-persona-chat-profile-read-tools.md`
- [x] T013 Run scans for provider calls, write SQL, raw PersonaDocument reads, `/test`, manual DTO builders, and markers
- [x] T014 Run `pnpm contracts:check`, `pnpm provider-surface:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
