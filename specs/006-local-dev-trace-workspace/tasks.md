# Tasks: Local Developer Trace Workspace

**Input**: Design documents from `specs/006-local-dev-trace-workspace/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Required. This feature must be implemented test-first and validated with real provider/API interfaces. Temporary validation workspaces live under repository `tmp/`.

**Organization**: Tasks are grouped by user story so each story remains independently testable.

## Phase 1: Setup

**Purpose**: Establish feature scaffolding and preflight gates.

- [X] T001 Read `docs/reference/README.md`, `docs/reference/input_example/feishu_input.txt`, `docs/reference/responseAPI_example/POST.md`, and `docs/reference/responseAPI_example/json_schema/post.md` before editing import or provider paths.
- [X] T002 Verify `.specify/feature.json` points to `specs/006-local-dev-trace-workspace` and keep `AGENTS.md` Spec Kit section pointed at `specs/006-local-dev-trace-workspace/plan.md`.
- [X] T003 Create `packages/local-trace/package.json`, `packages/local-trace/tsconfig.json`, and `packages/local-trace/src/index.ts` package skeleton.
- [X] T004 Update root `tsconfig.json` and `tsconfig.base.json` so `@persona-agent/local-trace` builds and resolves.
- [X] T005 Update `package.json` workspace dependency references only if needed; reuse existing root `pino` dependency instead of introducing another logger.
- [X] T006 Verify ignore coverage for local validation artifacts by ensuring repository `.gitignore` ignores `tmp/` and generated local trace outputs.

---

## Phase 2: Foundational

**Purpose**: Blocking contracts, tests, and preflight checks required before user stories.

- [X] T007 Run `pnpm check:provider` against active `.env` or `.env.local`; if unavailable, pause implementation and request user assistance.
- [X] T008 Start or verify repository Docker services with `docker compose up -d postgres redis` and `docker compose ps` before integration validation.
- [X] T009 [P] Add failing local trace file contract tests in `tests/contract/local-trace-file-contract.test.ts`.
- [X] T010 [P] Add failing path/config unit tests in `tests/unit/local-trace-paths.test.ts`.
- [X] T011 [P] Add failing redaction unit tests in `tests/unit/local-trace-redaction.test.ts`.
- [X] T012 [P] Add failing dialogue snapshot writer tests in `tests/unit/dialogue-snapshot-writer.test.ts`.
- [X] T013 [P] Add failing runtime integration tests in `tests/integration/local-trace-runtime.integration.test.ts` covering enabled and disabled mode with repository `tmp/` workspace directories.
- [X] T014 Implement local trace configuration parsing in `packages/local-trace/src/config.ts`.
- [X] T015 Implement workspace path validation and `.persona/trace` plus `.persona/dialogue` directory preparation in `packages/local-trace/src/paths.ts`.
- [X] T016 Implement recursive secret redaction in `packages/local-trace/src/redaction.ts`.
- [X] T017 Export foundational APIs from `packages/local-trace/src/index.ts`.

**Checkpoint**: Foundational local trace package APIs compile, and failing tests now point at behavior gaps rather than missing files.

---

## Phase 3: User Story 1 - Capture Provider Calls Locally (Priority: P1) MVP

**Goal**: Developers can inspect each provider-backed model call in `.persona/trace/model-calls.jsonl`.

**Independent Test**: Enable local trace with `PERSONA_LOCAL_WORKSPACE_DIR=tmp/local-trace-real-provider`, trigger a real provider-backed runtime path, and verify one JSONL record with input, output, model, latency, token usage if reported, provider provenance, and no secrets.

### Tests for User Story 1

- [X] T018 [P] [US1] Extend `tests/contract/local-trace-file-contract.test.ts` to assert model-call JSONL required fields, no standalone local trace schema version, existing prompt/schema provenance fields, and one-valid-JSON-object-per-line behavior.
- [X] T019 [P] [US1] Extend `tests/integration/local-trace-runtime.integration.test.ts` to call a provider-backed code path through real request/result interfaces and assert local JSONL output in `tmp/`.

### Implementation for User Story 1

- [X] T020 [US1] Implement Pino-backed model-call JSONL writer in `packages/local-trace/src/model-call-trace.ts`.
- [X] T021 [US1] Add local trace configuration to `apps/worker/src/env.ts` and `apps/api/src/env.ts`.
- [X] T022 [US1] Integrate model-call trace writing into `apps/worker/src/jobs/window-extraction-orchestration.ts` after provider success, provider failure, and parse rejection outcomes.
- [X] T023 [US1] Integrate model-call trace writing into `apps/api/src/routes/persona-answers.ts` for persona grounded answer provider calls.
- [X] T024 [US1] Ensure model-call trace records use existing `providerSurfaceId`, `promptTemplateId`, `jsonSchemaId`, `schemaName`, and policy identifiers where available without creating new prompt/schema versions.
- [X] T025 [US1] Run targeted US1 tests and a real provider validation using repository `tmp/local-trace-real-provider` workspace.

**Checkpoint**: User Story 1 works independently and writes real provider-call JSONL only when enabled.

---

## Phase 4: User Story 2 - Snapshot Imported Dialogue Locally (Priority: P2)

**Goal**: Developers can inspect submitted dialogue input and canonical normalized dialogue artifacts in `.persona/dialogue/{timestamp}/`.

**Independent Test**: Enable local trace with `PERSONA_LOCAL_WORKSPACE_DIR=tmp/local-trace-import`, submit Feishu text or JSONL through the normal import route path, and verify manifest/source/canonical-message files.

### Tests for User Story 2

- [X] T026 [P] [US2] Extend `tests/unit/dialogue-snapshot-writer.test.ts` to assert manifest/source/canonical JSONL files for normalized imports and parser rejection snapshots.
- [X] T027 [P] [US2] Extend `tests/integration/local-trace-runtime.integration.test.ts` to submit a real source import route flow and assert dialogue snapshot files under repository `tmp/`.

### Implementation for User Story 2

- [X] T028 [US2] Implement dialogue snapshot writer in `packages/local-trace/src/dialogue-snapshot.ts`.
- [X] T029 [US2] Integrate dialogue snapshot writing into `apps/api/src/routes/sources.ts` after normalization succeeds and persistence readback is available.
- [X] T030 [US2] Preserve parser/import metadata in dialogue manifests without adding persona claims or downstream evidence objects.
- [X] T031 [US2] Run targeted US2 tests with `tmp/local-trace-import` workspace.

**Checkpoint**: User Story 2 works independently and writes dialogue snapshots only when enabled.

---

## Phase 5: User Story 3 - Keep Local Debug Trace Separate From Product Audit (Priority: P3)

**Goal**: Local trace is a developer sidecar and does not replace DB-backed ProviderTrace, AnswerTrace, or `/test` audit behavior.

**Independent Test**: Run enabled and disabled local trace flows, verify DB-backed tests still pass, and verify disabled mode creates no `.persona/` artifacts.

### Tests for User Story 3

- [X] T032 [P] [US3] Extend `tests/integration/local-trace-runtime.integration.test.ts` to assert disabled mode does not create `.persona/trace` or `.persona/dialogue`.
- [X] T033 [P] [US3] Add or extend assertions in existing provider/answer tests so DB-backed `ProviderTrace` and `AnswerTrace` behavior remains independent from local trace files.

### Implementation for User Story 3

- [X] T034 [US3] Ensure local trace package exposes no-op writer behavior when disabled in `packages/local-trace/src/index.ts`.
- [X] T035 [US3] Ensure API and worker continue normal runtime behavior when local trace is disabled or absent.
- [X] T036 [US3] Ensure local trace filesystem errors produce explicit diagnostics and do not silently write malformed JSONL.
- [X] T037 [US3] Run disabled-mode and product-audit separation tests.

**Checkpoint**: Local trace can be disabled without affecting product runtime or DB-backed audit state.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, README inventory, and final validation.

- [X] T038 [P] Update `packages/local-trace/README.md` with file inventory, business logic, dependencies, and consumers.
- [X] T039 [P] Update `apps/api/README.md` for local trace env handling, source snapshot writing, and persona answer trace writing.
- [X] T040 [P] Update `apps/worker/README.md` for local trace env handling and window extraction trace writing.
- [X] T041 [P] Update `tests/README.md` with local trace contract/unit/integration test inventory.
- [X] T042 Run `git status --short --branch` and `git diff --check`.
- [X] T043 Run targeted local trace tests: `./node_modules/.bin/vitest run tests/contract/local-trace-file-contract.test.ts tests/unit/local-trace-paths.test.ts tests/unit/local-trace-redaction.test.ts tests/unit/dialogue-snapshot-writer.test.ts tests/integration/local-trace-runtime.integration.test.ts --passWithNoTests`.
- [X] T044 Run real-interface validation with `PERSONA_LOCAL_WORKSPACE_DIR=tmp/local-trace-real-provider pnpm check:provider` and one provider-backed runtime call that writes `.persona/trace/model-calls.jsonl`.
- [X] T045 Run full validation: `pnpm typecheck`, `pnpm test`, `pnpm lint`.
- [X] T046 Run forbidden-token scan: `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i` and resolve implementation hits.
- [X] T047 Confirm all tasks in `specs/006-local-dev-trace-workspace/tasks.md` are marked complete.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on setup and blocks all user stories.
- **US1 (Phase 3)**: Depends on foundational package/config/redaction APIs.
- **US2 (Phase 4)**: Depends on foundational package APIs; can proceed after US1 if shared writer APIs are stable.
- **US3 (Phase 5)**: Depends on US1 and US2 integrations.
- **Polish (Phase 6)**: Depends on completed target stories.

### User Story Dependencies

- **US1**: MVP and highest priority.
- **US2**: Can reuse local trace package but does not require provider runtime.
- **US3**: Requires both enabled model-call and dialogue paths to verify separation and disabled mode.

### Parallel Opportunities

- T009-T013 can be written in parallel after T003-T006.
- T018-T019 can be written in parallel.
- T026-T027 can be written in parallel.
- T032-T033 can be written in parallel.
- README updates T038-T041 can run in parallel after implementation is stable.

## Implementation Strategy

1. Complete setup and provider/Docker preflight.
2. Write failing tests for the local trace package and runtime paths.
3. Implement `packages/local-trace` first.
4. Wire worker/API provider call traces for US1 and validate with real provider interfaces.
5. Wire source import dialogue snapshots for US2.
6. Prove disabled mode and DB audit separation for US3.
7. Update README inventories and run all validation commands.
