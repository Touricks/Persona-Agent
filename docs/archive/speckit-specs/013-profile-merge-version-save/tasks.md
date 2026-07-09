# Tasks: Profile Merge and PersonaDocument Version Save

**Input**: Design documents from `specs/013-profile-merge-version-save/`

## Phase 1: Setup

- [x] T001 Create `specs/013-profile-merge-version-save/spec.md`
- [x] T002 Create `specs/013-profile-merge-version-save/plan.md`
- [x] T003 Create `specs/013-profile-merge-version-save/data-model.md`
- [x] T004 Confirm Task 13 is provider-free

## Phase 2: Contracts

- [x] T005 Add save-version request/result schemas in `packages/contracts/src/profile-build.ts`
- [x] T006 Add contract parser and ownership metadata coverage

## Phase 3: Persistence

- [x] T007 Add `ProfileBuildRepository.savePersonaVersion` transaction
- [x] T008 Add persona profile block materialization helpers
- [x] T009 Add DB repository coverage for changed save, duplicate no-delta, and invalid role rollback

## Phase 4: Docs and Validation

- [x] T010 Update touched READMEs
- [x] T011 Add task summary at `docs/logs/task_summary/013-profile-merge-version-save.md`
- [x] T012 Run scans for provider calls, unauthorized memory writes, `/test`, manual DTO builders, and markers
- [x] T013 Run `pnpm contracts:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
