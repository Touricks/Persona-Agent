# Tasks: Provider Surface Registry

**Input**: Design documents from `specs/005-provider-surface-registry/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Required by FR-012 and quickstart validation. Write or update tests first, confirm they fail for the missing behavior, then implement.

**Organization**: Tasks are grouped by user story so registry inspection, AI request-builder reuse, and contracts authority can be implemented and validated independently.

**Layout Note**: T037-T045 supersede the earlier `src/provider/*` file layout with the accepted `src/prompts/*`, `src/schemas/*`, and `src/registry.ts` provider-surface package structure. T001-T036 remain recorded as the original registry baseline tasks.

## Phase 1: Setup

**Purpose**: Prepare the workspace package and verify provider/reference prerequisites before provider-backed implementation begins.

- [X] T001 Read `docs/reference/README.md` and files under `docs/reference/responseAPI_example/` before editing `packages/ai/src/v8/window-extraction.ts` or `packages/ai/src/v8/persona-answer.ts`
- [X] T002 Inspect active `.env` and `.env.local`, then run `pnpm check:provider` before editing `packages/ai/src/v8/window-extraction.ts` or `packages/ai/src/v8/persona-answer.ts`; stop if the configured provider is unavailable
- [X] T003 Create the `@persona-agent/provider-surface` package scaffold in `packages/provider-surface/package.json`, `packages/provider-surface/tsconfig.json`, `packages/provider-surface/src/index.ts`, and `packages/provider-surface/src/provider/index.ts`
- [X] T004 Add `packages/provider-surface` to root TypeScript project references in `tsconfig.json`
- [X] T005 Add `@persona-agent/provider-surface` as a workspace dependency in `packages/ai/package.json`

---

## Phase 2: Foundational

**Purpose**: Establish shared type and package-boundary foundations that all user stories rely on.

**Critical**: No user story implementation should start until Phase 1 and Phase 2 are complete.

- [X] T006 [P] Define provider registry TypeScript types in `packages/provider-surface/src/provider/types.ts`
- [X] T007 [P] Create an initial module inventory for the new package in `packages/provider-surface/README.md`
- [X] T008 Add package-boundary assertions for forbidden `packages/provider-surface` imports in `tests/contract/provider-surface-registry.contract.test.ts`

**Checkpoint**: `packages/provider-surface` exists, compiles as a workspace package target, and has a documented boundary before story behavior is implemented.

---

## Phase 3: User Story 1 - Inspect Provider Surfaces In One Place (Priority: P1) MVP

**Goal**: A maintainer can inspect every current provider-backed call, prompt template, provider-facing JSON schema, consumer, and runtime parser reference under `packages/provider-surface`.

**Independent Test**: Import the registry from `@persona-agent/provider-surface` and assert all six current provider surfaces are registered with complete metadata and strict provider JSON schemas.

### Tests for User Story 1

- [X] T009 [US1] Write failing registry coverage tests for all six provider call ids in `tests/contract/provider-surface-registry.contract.test.ts`
- [X] T010 [US1] Write failing provider JSON schema strictness tests for root, observation, evidence pointer, and answer schemas in `tests/contract/provider-surface-registry.contract.test.ts`
- [X] T011 [US1] Write failing registry getter export tests for `getProviderSurfaceEntry`, `getWindowExtractionSurface`, and `getPersonaGroundedAnswerSurface` in `tests/contract/provider-surface-registry.contract.test.ts`

### Implementation for User Story 1

- [X] T012 [US1] Move provider prompt templates into `packages/provider-surface/src/provider/prompts.ts`
- [X] T013 [US1] Move provider-facing Responses API JSON schema objects into `packages/provider-surface/src/provider/json-schemas.ts`
- [X] T014 [US1] Implement provider surface entries and getter functions in `packages/provider-surface/src/provider/registry.ts`
- [X] T015 [US1] Export provider registry API from `packages/provider-surface/src/provider/index.ts` and `packages/provider-surface/src/index.ts`
- [X] T016 [US1] Update `packages/provider-surface/README.md` with code-file inventory, business logic, dependencies, and consumers for the provider registry package

**Checkpoint**: User Story 1 is complete when `tests/contract/provider-surface-registry.contract.test.ts` passes and a maintainer can inspect all provider prompt/schema pairs under `packages/provider-surface/src/provider/`.

---

## Phase 4: User Story 2 - Reuse Registry In AI Request Builders (Priority: P2)

**Goal**: Existing provider request builders consume the shared registry instead of owning duplicate prompt or provider JSON schema literals.

**Independent Test**: Existing window extraction and persona grounded answer request-builder tests pass while asserting the generated request uses registry-sourced instructions and JSON schema objects.

### Tests for User Story 2

- [X] T017 [P] [US2] Update `tests/unit/window-extraction-provider.test.ts` with failing assertions that all five `buildWindowExtractionRequest` domains use `getWindowExtractionSurface` prompt and JSON schema data
- [X] T018 [P] [US2] Update `tests/unit/persona-answer-provider.test.ts` with failing assertions that `buildPersonaGroundedAnswerRequest` uses `getPersonaGroundedAnswerSurface` prompt and JSON schema data

### Implementation for User Story 2

- [X] T019 [US2] Refactor `packages/ai/src/v8/window-extraction.ts` to import `getWindowExtractionSurface` from `@persona-agent/provider-surface` and remove local provider prompt/schema source-of-truth code
- [X] T020 [US2] Refactor `packages/ai/src/v8/persona-answer.ts` to import `getPersonaGroundedAnswerSurface` from `@persona-agent/provider-surface` and remove local provider prompt/schema source-of-truth code
- [X] T021 [US2] Update `packages/ai/README.md` with the new `@persona-agent/provider-surface` dependency, provider request-builder consumer role, and changed source-file responsibilities

**Checkpoint**: User Story 2 is complete when request-builder unit tests prove registry reuse and `packages/ai/src/v8/window-extraction.ts` plus `packages/ai/src/v8/persona-answer.ts` no longer own hidden provider prompt/schema literals.

---

## Phase 5: User Story 3 - Preserve Contracts As Runtime Authority (Priority: P3)

**Goal**: Provider-facing JSON schemas remain separate from runtime DTO validation, and `packages/contracts` remains the authoritative Zod parser source for provider output.

**Independent Test**: Provider output parser tests import runtime schemas from `@persona-agent/contracts`, strict forbidden-field tests still reject invalid provider output, and `@persona-agent/provider-surface` does not import contracts or fork runtime DTO validation.

### Tests for User Story 3

- [X] T022 [P] [US3] Add failing persona grounded answer parser export coverage in `tests/contract/provider-output.contract.test.ts`
- [X] T023 [P] [US3] Extend forbidden-field coverage for persona grounded answer provider output in `tests/contract/provider-output-forbidden-fields.contract.test.ts`
- [X] T024 [P] [US3] Extend `tests/contract/provider-surface-registry.contract.test.ts` to assert every registry `runtimeParserRef` points to `@persona-agent/contracts` while `packages/provider-surface/src/provider/registry.ts` imports no runtime parser package

### Implementation for User Story 3

- [X] T025 [US3] Move `personaAnswerProviderOutputSchema` and `PersonaAnswerProviderOutput` from `packages/ai/src/v8/persona-answer.ts` into `packages/contracts/src/v8/provider.ts`
- [X] T026 [US3] Refactor `packages/ai/src/v8/persona-answer.ts` to import persona answer parser types from `@persona-agent/contracts`
- [X] T027 [US3] Verify `packages/contracts/src/index.ts` exports the persona answer provider parser through `packages/contracts/src/v8/provider.ts`
- [X] T028 [US3] Update `packages/contracts/README.md` with the persona answer provider output parser inventory and consumers

**Checkpoint**: User Story 3 is complete when provider output contract tests pass and runtime parsing remains exclusively owned by `packages/contracts`.

---

## Phase 6: Polish & Cross-Cutting Validation

**Purpose**: Verify the whole slice, update inventories, and ensure no drift or forbidden implementation shortcuts remain.

- [X] T029 [P] Update `tests/README.md` with the new provider surface registry contract test inventory and provider-focused validation commands
- [X] T030 Run targeted registry tests from `specs/005-provider-surface-registry/quickstart.md` against `tests/contract/provider-surface-registry.contract.test.ts`
- [X] T031 Run targeted provider builder tests from `specs/005-provider-surface-registry/quickstart.md` against `tests/unit/window-extraction-provider.test.ts` and `tests/unit/persona-answer-provider.test.ts`
- [X] T032 Run targeted parser authority tests from `specs/005-provider-surface-registry/quickstart.md` against `tests/contract/provider-output-forbidden-fields.contract.test.ts` and `tests/contract/provider-output.contract.test.ts`
- [X] T033 Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `git diff --check` from the repository root for files changed under `packages/provider-surface`, `packages/ai`, `packages/contracts`, `tests`, and `tsconfig.json`
- [X] T034 Run `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i` and resolve any implementation-file matches under `packages/provider-surface`, `packages/ai`, or `packages/contracts`
- [X] T035 Verify README freshness for changed modules in `packages/provider-surface/README.md`, `packages/ai/README.md`, `packages/contracts/README.md`, and `tests/README.md`
- [X] T036 Verify no provider prompt or provider JSON schema source-of-truth remains hidden in `packages/ai/src/v8/window-extraction.ts` or `packages/ai/src/v8/persona-answer.ts`

---

## Phase 7: Provider Surface Package Rename And Prompt Artifact Hardening

**Purpose**: Replace generic shared naming with a provider-surface package and upgrade prompt templates into inspectable five-part artifacts.

- [X] T037 Update provider surface tests to import `@persona-agent/provider-surface` and fail on any remaining generic shared runtime references
- [X] T038 Rename `packages/provider-surface` package metadata, workspace references, Vitest alias, TS path alias, and `packages/ai` dependency to `@persona-agent/provider-surface`
- [X] T039 Split provider-facing JSON schemas into domain files under `packages/provider-surface/src/schemas/`
- [X] T040 Split provider prompt artifacts into domain files under `packages/provider-surface/src/prompts/`
- [X] T041 Add `compileProviderPromptInstructions()` that compiles only `modelFacingPrompt` content and excludes `maintainer` metadata
- [X] T042 Upgrade `ProviderPromptTemplate` to `maintainer + modelFacingPrompt` with five prompt sections, synthetic examples, JSON schema, field semantics, and critical rules
- [X] T043 Refactor `packages/ai/src/v8/window-extraction.ts` and `packages/ai/src/v8/persona-answer.ts` to use `@persona-agent/provider-surface` registry, schemas, and compiler
- [X] T044 Update `packages/provider-surface/README.md`, `packages/ai/README.md`, `tests/README.md`, and `specs/005-provider-surface-registry/` to reflect the provider-surface package boundary
- [X] T045 Run targeted provider surface registry and request-builder tests after the rename and prompt artifact upgrade

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 Setup**: No dependencies; run first.
- **Phase 2 Foundational**: Depends on Phase 1; blocks all user stories.
- **Phase 3 US1**: Depends on Phase 2; MVP scope.
- **Phase 4 US2**: Depends on US1 because request builders need registry entries.
- **Phase 5 US3**: Depends on Phase 2 and can start once parser export tests are written, but final integration with US2 is required before completion.
- **Phase 6 Polish**: Depends on selected user stories being complete.

### User Story Dependencies

- **US1 Inspect Provider Surfaces**: Required first; creates `@persona-agent/provider-surface` registry behavior.
- **US2 Reuse Registry In AI Request Builders**: Depends on US1 registry exports.
- **US3 Preserve Contracts As Runtime Authority**: Can run partly in parallel with US1/US2 test work, but parser ownership must be reconciled before final validation.

### Within Each User Story

- Tests must be written or updated before implementation.
- Tests should fail for missing behavior before implementation starts.
- Implement package code only after the relevant failing tests exist.
- Update the module README before marking the story complete.

## Parallel Opportunities

- T006 and T007 can run in parallel after package scaffold exists.
- T017 and T018 can run in parallel because they target different unit test files.
- T022, T023, and T024 can run in parallel because they target parser export, forbidden-field behavior, and registry boundary behavior.
- T029 can run in parallel with final command validation after test inventory is known.

## Parallel Example: User Story 1

```bash
Task: "T009 [US1] Write failing registry coverage tests in tests/contract/provider-surface-registry.contract.test.ts"
Task: "T010 [US1] Write failing provider JSON schema strictness tests in tests/contract/provider-surface-registry.contract.test.ts"
Task: "T011 [US1] Write failing registry getter export tests in tests/contract/provider-surface-registry.contract.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "T017 [US2] Update tests/unit/window-extraction-provider.test.ts for registry-sourced window extraction requests"
Task: "T018 [US2] Update tests/unit/persona-answer-provider.test.ts for registry-sourced answer requests"
```

## Parallel Example: User Story 3

```bash
Task: "T022 [US3] Add persona answer parser export coverage in tests/contract/provider-output.contract.test.ts"
Task: "T023 [US3] Extend forbidden-field coverage in tests/contract/provider-output-forbidden-fields.contract.test.ts"
Task: "T024 [US3] Extend registry parser-reference boundary coverage in tests/contract/provider-surface-registry.contract.test.ts"
```

## Implementation Strategy

### MVP First

1. Complete Phase 1 and Phase 2.
2. Complete Phase 3 US1.
3. Stop and validate `tests/contract/provider-surface-registry.contract.test.ts`.
4. At this point, maintainers can inspect provider prompt/schema surfaces even before runtime request builders are refactored.

### Incremental Delivery

1. Deliver US1 to create the inspectable registry.
2. Deliver US2 to make runtime request builders consume the registry.
3. Deliver US3 to finish parser authority cleanup in `packages/contracts`.
4. Run Phase 6 validation before reporting implementation complete.

### Quality Gates

- Provider availability gate: T002 must pass before provider-backed code edits.
- TDD gate: Story tests T009-T011, T017-T018, and T022-T024 must be written before implementation tasks in their stories.
- README gate: T016, T021, T028, T029, and T035 must be complete for changed modules.
- No final-chain shortcut gate: T034 must have no implementation-file matches under `apps` or `packages`.
