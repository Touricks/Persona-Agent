# Tasks: Extraction as Controlled Workflow Tool

**Input**: Design documents from `specs/012-extraction-controlled-workflow-tool/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`, `docs/persona_memory_v10/architecture/05-profile-build-workflow.md`, `docs/persona_memory_v10/architecture/08-prompt-tool-surface-registry.md`, and `docs/reference/responseAPI_example/POST.md`

## Phase 1: Setup and Spec Package

- [x] T001 [P] Create `specs/012-extraction-controlled-workflow-tool/spec.md`
- [x] T002 [P] Create `specs/012-extraction-controlled-workflow-tool/plan.md`
- [x] T003 [P] Create `specs/012-extraction-controlled-workflow-tool/data-model.md`
- [x] T004 Confirm Task 12 provider gate with `.env.local` key presence and `/responses` completed text output

## Phase 2: Contracts and DB

- [x] T005 Add extraction signal-set and provider trace DTO schemas in `packages/contracts/src/profile-build.ts`
- [x] T006 Extend contract parser and ownership metadata tests in `packages/contracts/src/contracts.test.ts` and `packages/contracts/src/gate-metadata.ts`
- [x] T007 Add extraction input preparation in `packages/db/src/profile-build-repository.ts`
- [x] T008 Add provider trace and extract step/toolcall recording in `packages/db/src/profile-build-repository.ts`
- [x] T009 Add DB repository coverage in `packages/db/src/profile-build-repository.test.ts`

## Phase 3: Worker Extraction

- [x] T010 Add Responses API provider boundary/client in `apps/worker/src/profile-extraction-provider.ts`
- [x] T011 Add profile extraction service using provider-surface registry in `apps/worker/src/profile-extraction-service.ts`
- [x] T012 Export extraction service/provider from `apps/worker/src/index.ts`
- [x] T013 Add worker extraction success and rejection coverage in `apps/worker/src/queue-runtime.test.ts`

## Phase 4: Documentation and Validation

- [x] T014 Update touched module READMEs
- [x] T015 Add task summary at `docs/logs/task_summary/012-extraction-controlled-workflow-tool.md`
- [x] T016 Run scans for provider gate, product-memory writes, `/test`, manual DTO builders, mutable prompt tags, and disallowed implementation markers
- [x] T017 Run `pnpm contracts:check`, `pnpm db:check`, `pnpm worker:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
