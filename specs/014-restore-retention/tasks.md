# Tasks: Restore and Retention

**Input**: Design documents from `specs/014-restore-retention/`

## Phase 1: Setup

- [x] T001 Create `specs/014-restore-retention/spec.md`
- [x] T002 Create `specs/014-restore-retention/plan.md`
- [x] T003 Create `specs/014-restore-retention/data-model.md`
- [x] T004 Confirm Task 14 is provider-free

## Phase 2: Contracts

- [x] T005 Add restore and retention result schemas in `packages/contracts/src/profile-build.ts`
- [x] T006 Add parser and ownership metadata coverage

## Phase 3: Persistence

- [x] T007 Add restore head transaction in `packages/db/src/profile-build-repository.ts`
- [x] T008 Add source retention cleanup transaction in `packages/db/src/profile-build-repository.ts`
- [x] T009 Add DB tests for restore no-new-commit and retention source discard

## Phase 4: Docs and Validation

- [x] T010 Update touched READMEs
- [x] T011 Add task summary at `docs/logs/task_summary/014-restore-retention.md`
- [x] T012 Run scans for provider calls, forbidden commit/document writes in restore, `/test`, manual DTO builders, and markers
- [x] T013 Run `pnpm contracts:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
