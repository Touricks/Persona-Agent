# Tasks: Local Runtime Command Suite

## Phase 1: Setup

- [X] T001 Add root package scripts and runtime gitignore entries in `package.json` and `.gitignore`.
- [X] T002 [P] Add architecture/spec/plan documents in `docs/persona_memory_v10/architecture/12-local-runtime-commands.md` and `specs/028-local-runtime-commands/`.

## Phase 2: Worker Runtime Entrypoints

- [X] T003 Add Worker env loading, dev worker, and readiness CLI in `apps/worker/src/`.
- [X] T004 Update `apps/worker/package.json` and `apps/worker/README.md` for `dev` and `ready`.

## Phase 3: Local Dev CLI

- [X] T005 Add `packages/local-dev/package.json`, README, CLI, runtime orchestration, provider check, process state, and tests.
- [X] T006 Wire root local commands to `packages/local-dev`.

## Phase 4: Documentation And Validation

- [X] T007 Update root, API, Web, and local-dev READMEs for role commands.
- [X] T008 Run provider check, targeted tests, full validation commands, stub scan, and write task summary.
