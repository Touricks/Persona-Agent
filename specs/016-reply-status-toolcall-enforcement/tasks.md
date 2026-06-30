# Tasks: Reply Status Toolcall Enforcement

**Input**: Design documents from `specs/016-reply-status-toolcall-enforcement/`

## Phase 1: Setup

- [x] T001 Create `specs/016-reply-status-toolcall-enforcement/spec.md`
- [x] T002 Create `specs/016-reply-status-toolcall-enforcement/plan.md`
- [x] T003 Create `specs/016-reply-status-toolcall-enforcement/data-model.md`
- [x] T004 Confirm Task 16 is provider-free enforcement work

## Phase 2: Contracts and Registry

- [x] T005 Add reply-status tool input and final reply input schemas in `packages/contracts/src/chat.ts`
- [x] T006 Add parser and ownership coverage
- [x] T007 Align provider-surface parser refs for reply-status and final-reply inputs

## Phase 3: Runtime Enforcement

- [x] T008 Add DeepAgent runtime status policy tool helper
- [x] T009 Add final reply input builder that requires a prior status tool result
- [x] T010 Add final output parser that rejects model-authored `replyStatus`
- [x] T011 Add DeepAgent runtime tests for status-before-final enforcement

## Phase 4: Docs and Validation

- [x] T012 Update touched READMEs
- [x] T013 Add task summary at `docs/logs/task_summary/016-reply-status-toolcall-enforcement.md`
- [x] T014 Run scans for provider calls, final status bypass, model-authored replyStatus, `/test`, manual DTO builders, and markers
- [x] T015 Run `pnpm contracts:check`, `pnpm provider-surface:check`, `pnpm deepagent-runtime:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
