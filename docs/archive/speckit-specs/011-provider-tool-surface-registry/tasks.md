# Tasks: Provider and Tool Surface Registry

**Input**: Design documents from `specs/011-provider-tool-surface-registry/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`, `docs/persona_memory_v10/architecture/08-prompt-tool-surface-registry.md`, `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md`, and `docs/reference/responseAPI_example/POST.md`

**Tests**: Provider-surface registry tests, root validation gates, required scans.

## Phase 1: Setup and Spec Package

- [x] T001 [P] Create `specs/011-provider-tool-surface-registry/spec.md`
- [x] T002 [P] Create `specs/011-provider-tool-surface-registry/plan.md`
- [x] T003 [P] Create `specs/011-provider-tool-surface-registry/data-model.md`
- [x] T004 Confirm Task 11 provider gate with `.env.local` key presence and `/responses` completed text output

## Phase 2: Registry Implementation

- [x] T005 Add provider/tool registry types and constants in `packages/provider-surface/src/index.ts`
- [x] T006 Add provider prompt template entries for model-backed profile extraction and final reply surfaces in `packages/provider-surface/src/index.ts`
- [x] T007 Add response schema metadata for model-facing and tool-facing outputs in `packages/provider-surface/src/index.ts`
- [x] T008 Add tool surface entries for profile build, profile read, reply status, final reply, workflow control, and agent chat import in `packages/provider-surface/src/index.ts`
- [x] T009 Add DeepAgent config metadata for Persona Chat and Profile Build workflow routines in `packages/provider-surface/src/index.ts`
- [x] T010 Add lookup and caller-permission helper functions in `packages/provider-surface/src/index.ts`

## Phase 3: Tests and Scripts

- [x] T011 Add registry completeness, uniqueness, prompt/schema integrity, caller permission, and final reply schema tests in `packages/provider-surface/src/provider-surface.test.ts`
- [x] T012 Add `provider-surface:check` script in `packages/provider-surface/package.json`
- [x] T013 Add root `provider-surface:check` script in `package.json`

## Phase 4: Documentation and Validation

- [x] T014 Update `packages/provider-surface/README.md`
- [x] T015 Add task summary at `docs/logs/task_summary/011-provider-tool-surface-registry.md`
- [x] T016 Run scans for provider request code, mutable prompt tags, DB/product memory writes, `/test`, manual DTO builders, and disallowed implementation markers in touched implementation files
- [x] T017 Run `pnpm provider-surface:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`

## Dependencies

- T005-T010 block registry tests.
- T011-T013 block package-level validation.
- T014-T017 must run after touched module code is complete.
