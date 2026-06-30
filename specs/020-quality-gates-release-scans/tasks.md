# Tasks: Quality Gates and Release Scans

**Input**: Design documents from `specs/020-quality-gates-release-scans/`

## Phase 1: Setup

- [x] T001 Read `docs/persona_memory_v10/architecture/09-testing-quality-gates.md`
- [x] T002 Read `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`
- [x] T003 Create Task 20 spec, plan, data-model, and task ledger

## Phase 2: Preflight

- [x] T004 Confirm cwd, branch status, package manager files, Node.js version, and pnpm version
- [x] T005 Confirm Docker Compose health for Postgres, Redis, and MinIO
- [x] T006 Confirm required environment keys without printing secrets
- [x] T007 Run frozen dependency install and provider endpoint health check

## Phase 3: Release Checks

- [x] T008 Run package checks for contracts, DB, API, web, worker, provider-surface, DeepAgent runtime, object-store, and persona-core
- [x] T009 Run baseline `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
- [x] T010 Run DTO width, deprecated DTO, reply-status/ProfileBlock, BullMQ ownership, queue/outbox, manual DTO builder, `/test`, and marker scans

## Phase 4: Reporting

- [x] T011 Classify residual scan matches
- [x] T012 Add task summary at `docs/logs/task_summary/020-quality-gates-release-scans.md`
