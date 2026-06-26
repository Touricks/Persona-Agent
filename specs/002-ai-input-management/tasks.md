# Tasks: AI Input Management Package

**Input**: Design documents from `/specs/002-ai-input-management/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`

**Tests**: TDD is required for this slice. Test tasks appear before the implementation tasks they validate.

**Organization**: Tasks are grouped by user story so each story can be implemented and verified independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel because it touches a different file set and has no dependency on incomplete tasks
- **[Story]**: Maps to `US1`, `US2`, or `US3` from `spec.md`
- Every task includes exact repository paths

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Add the shared AI package shell and wire it into the monorepo build graph.

- [X] T001 Create `packages/ai/package.json`, `packages/ai/tsconfig.json`, and `packages/ai/src/index.ts`
- [X] T002 Add `packages/ai` to root TypeScript project references in `tsconfig.json`
- [X] T003 Add `@persona-agent/ai` workspace dependencies and TS references in `packages/persona-core/package.json`, `packages/persona-core/tsconfig.json`, `apps/worker/package.json`, `apps/worker/tsconfig.json`, `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/api/package.json`, and `apps/api/tsconfig.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Establish provider-neutral types, provider configuration health, and test guards that all stories rely on.

**CRITICAL**: No user story work begins until this phase is complete.

- [X] T004 [P] Create failing API provider env tests in `tests/unit/api-provider-env.test.ts`
- [X] T005 [P] Create failing provider structured-output tests in `tests/unit/ai-structured-output.test.ts`
- [X] T006 Implement provider request, trace, API env profile, and structured output helpers in `packages/ai/src/provider/provider.ts`, `apps/api/src/provider.ts`, and `packages/ai/src/provider/structured-output.ts`
- [X] T007 [P] Add production/demo mock-import guard test in `tests/unit/no-runtime-mock-provider.test.ts`

**Checkpoint**: `packages/ai` can be imported, provider health is explicit, and mock provider runtime leakage is test-detectable.

---

## Phase 3: User Story 1 - Centralize LLM Inputs (Priority: P1) MVP

**Goal**: Centralize LLM-facing request templates and builders for extraction, answer expression, correction guidance, and memory patches under `packages/ai`.

**Independent Test**: Import every request builder from `@persona-agent/ai`, build provider requests from contract-shaped records, and verify no prompt/request template remains inline in `packages/persona-core` or `apps/worker`.

### Tests for User Story 1

- [X] T008 [P] [US1] Create failing request-builder tests in `tests/unit/ai-request-builders.test.ts`
- [X] T009 [P] [US1] Create failing persona-core integration test for provider-built transfer answers in `tests/integration/provider-transfer-answer.integration.test.ts`

### Implementation for User Story 1

- [X] T010 [P] [US1] Implement attitude-card extraction templates and builders in `packages/ai/src/prompts/attitude-card-extraction.ts`
- [X] T011 [P] [US1] Implement transfer-answer templates and builders in `packages/ai/src/prompts/transfer-answer.ts`
- [X] T012 [P] [US1] Implement correction-guidance templates and builders in `packages/ai/src/prompts/correction-guidance.ts`
- [X] T013 [P] [US1] Implement memory-patch templates and builders in `packages/ai/src/prompts/memory-patch.ts`
- [X] T014 [US1] Replace inline LLM-facing prompt/request strings in `packages/persona-core/src/answers/response-composer.ts`, `packages/persona-core/src/corrections/feedback-classifier.ts`, and `packages/persona-core/src/llm/provider.ts` with imports from `@persona-agent/ai`
- [X] T015 [US1] Update worker answer generation to consume `@persona-agent/ai` provider/request builders in `apps/worker/src/jobs/generate-transfer-answer.ts`

**Checkpoint**: User Story 1 works independently when `pnpm exec vitest run tests/unit/ai-request-builders.test.ts tests/integration/provider-transfer-answer.integration.test.ts` passes.

---

## Phase 4: User Story 2 - Demo Fixtures Are Explicit Assets (Priority: P2)

**Goal**: Move demo workspace records, card/correction/memory/gap records, and transfer-question eval inputs into named `packages/ai` fixture modules.

**Independent Test**: Web and `/test` surfaces import fixture sets from `@persona-agent/ai`; changing a fixture module updates the scenario without editing UI page logic.

### Tests for User Story 2

- [X] T016 [P] [US2] Create failing demo fixture boundary tests in `tests/unit/ai-demo-fixtures.test.ts`
- [X] T017 [P] [US2] Create failing Playwright fixture-source assertions in `tests/e2e/ai-fixture-boundary.spec.ts`

### Implementation for User Story 2

- [X] T018 [P] [US2] Implement named demo workspace fixture in `packages/ai/src/demo/workspace-demo.ts`
- [X] T019 [P] [US2] Implement card, correction, memory, and evidence-gap fixtures in `packages/ai/src/demo/card-demo.ts`, `packages/ai/src/demo/correction-demo.ts`, `packages/ai/src/demo/memory-demo.ts`, and `packages/ai/src/demo/evidence-gap-demo.ts`
- [X] T020 [P] [US2] Implement transfer-question eval fixture in `packages/ai/src/eval/transfer-questions.ts`
- [X] T021 [US2] Replace page-local demo records in `apps/web/app/workspaces/[workspaceId]/page.tsx` and `apps/web/app/test/workspaces/[workspaceId]/*/page.tsx` with imports from `@persona-agent/ai`
- [X] T022 [US2] Replace duplicated test fixture records in `tests/utils/fixtures.ts` with imports or thin adapters around `@persona-agent/ai`

**Checkpoint**: User Story 2 works independently when `pnpm exec vitest run tests/unit/ai-demo-fixtures.test.ts` and `pnpm test:e2e -- --grep "AI fixture boundary"` pass.

---

## Phase 5: User Story 3 - No Hardcoded Mock Interfaces In Deliverables (Priority: P3)

**Goal**: Ensure delivered runtime/demo answer flows use configured provider interfaces when healthy and never silently fall back to mock responses.

**Independent Test**: With a valid `.env.local`, provider-backed tests call the configured provider and record trace metadata; without a healthy provider, E2E skips or fails with an explicit provider-unavailable reason.

### Tests for User Story 3

- [X] T023 [P] [US3] Create failing provider-backed E2E health test in `tests/e2e/provider-backed-transfer-answer.spec.ts`
- [X] T024 [P] [US3] Create failing API/provider integration test in `tests/integration/api-provider-transfer-answer.integration.test.ts`

### Implementation for User Story 3

- [X] T025 [US3] Add configured provider construction and provider-unavailable errors in `apps/api/src/provider.ts` and `packages/ai/src/provider/provider.ts`
- [X] T026 [US3] Update transfer-answer service to require provider-generated response text outside test fixtures in `apps/api/src/modules/transfer-answers/service.ts` and `packages/persona-core/src/answers/response-composer.ts`
- [X] T027 [US3] Add explicit test-only mock provider fixture in `tests/utils/test-llm-provider.ts`
- [X] T028 [US3] Wire provider-aware E2E setup to `.env.local` in `tests/e2e/provider-backed-transfer-answer.spec.ts`

**Checkpoint**: User Story 3 works independently when provider-aware integration tests either call the healthy provider or report an explicit unavailable reason without mock fallback.

---

## Final Phase: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, manual usage, and full validation across all stories.

- [X] T029 [P] Add real-file upload and question-answering user manual in `docs/user-manual-real-files.md`
- [X] T030 Update `specs/002-ai-input-management/quickstart.md` with provider env keys, fixture switching, and real-file manual validation commands
- [X] T031 Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and provider-aware `pnpm test:e2e`; document unavailable provider skips in `specs/002-ai-input-management/quickstart.md`
- [X] T032 Verify all 002 tasks are marked complete and run `git diff --check`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies
- **Foundational (Phase 2)**: Depends on Setup and blocks all user stories
- **US1 (Phase 3)**: Depends on Foundational; MVP scope
- **US2 (Phase 4)**: Depends on Foundational and may reuse US1 package exports
- **US3 (Phase 5)**: Depends on US1 provider request builders and Foundational provider health helpers
- **Polish**: Depends on all desired user stories

### User Story Dependencies

- **US1**: Can start after Foundational; no dependency on US2 or US3
- **US2**: Can start after Foundational; imports package exports created in Phase 1
- **US3**: Starts after US1 because runtime answer generation needs transfer-answer provider request builders

### Parallel Opportunities

- T004, T005, and T007 can be written in parallel after setup
- T008 and T009 can be written in parallel
- T010, T011, T012, and T013 can be implemented in parallel
- T016 and T017 can be written in parallel
- T018, T019, and T020 can be implemented in parallel
- T023 and T024 can be written in parallel
- T029 can be drafted in parallel with final validation

---

## Parallel Example: User Story 1

```bash
# Request-builder tests can be started together:
Task: "Create failing request-builder tests in tests/unit/ai-request-builders.test.ts"
Task: "Create failing persona-core integration test for provider-built transfer answers in tests/integration/provider-transfer-answer.integration.test.ts"

# Prompt modules can be implemented together:
Task: "Implement attitude-card extraction templates and builders in packages/ai/src/prompts/attitude-card-extraction.ts"
Task: "Implement transfer-answer templates and builders in packages/ai/src/prompts/transfer-answer.ts"
Task: "Implement correction-guidance templates and builders in packages/ai/src/prompts/correction-guidance.ts"
Task: "Implement memory-patch templates and builders in packages/ai/src/prompts/memory-patch.ts"
```

---

## Implementation Strategy

### MVP First (US1)

1. Complete setup and foundational provider helpers.
2. Implement US1 request builders and persona-core/worker imports.
3. Validate request builders and provider-backed transfer-answer integration.
4. Stop and confirm no inline LLM-facing prompt/request strings remain in runtime packages.

### Incremental Delivery

1. Add US1 request builders and runtime imports.
2. Add US2 fixture modules and web/test imports.
3. Add US3 provider-backed runtime/E2E enforcement.
4. Finish manual and full validation.

### TDD Loop

For each story, write the listed test first, run the focused command to observe failure, implement the task, rerun focused tests, then run broader gates in the final phase.
