# Tasks: Provider Extraction Runtime

**Input**: Design documents from `/specs/003-provider-extraction-runtime/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: TDD is required by the feature request and spec. Write the listed tests first, confirm they fail for the intended missing behavior, then implement.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested independently after the shared foundation is complete.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel after dependencies in the same phase are satisfied
- **[Story]**: User story label from [spec.md](./spec.md)
- Every task includes an exact repository path

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Verify provider, DB, Redis, queue-runtime prerequisites, and reference authority before provider-backed code changes.

- [x] T001 Run preflight status and dependency checks from `specs/003-provider-extraction-runtime/quickstart.md`
- [x] T002 Inspect active `.env` and `.env.local` for `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, `TEXT_API_KEY`, `DATABASE_URL`, and `REDIS_URL` without printing secret values in `.env`
- [x] T003 Run `docker compose ps postgres redis` and verify this repository's Postgres host port `5433` and Redis host port `6380` from repository root `.`
- [x] T004 Verify DB Import Foundation is complete or explicitly verified using `tests/integration/db-import-foundation.test.ts`
- [x] T005 Verify Queue Runtime is complete or explicitly verified using `specs/002-bullmq-queue-runtime/tasks.md`
- [x] T006 Run `pnpm check:provider` from repository root `.` and stop implementation if provider is missing, unauthorized, unreachable, or unhealthy
- [x] T007 [P] Review provider authority in `docs/core/architecture/agent_v1.md`, `docs/core/architecture/runtime_flow_v1.md`, and `docs/core/architecture/backend_v1.md`
- [x] T008 [P] Review behavior-level API authority in `docs/core/contracts/contract_mapping_v1.md`
- [x] T009 [P] Review provider protocol examples in `docs/reference/README.md`, `docs/reference/responseAPI_example/POST.md`, and `docs/reference/responseAPI_example/json_schema/post.md`
- [x] T010 [P] Confirm provider extraction must not generate OpenAPI in `specs/003-provider-extraction-runtime/plan.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared provider contracts, trace persistence boundaries, worker seams, audit contracts, and redaction helpers that block all user stories.

**Critical**: No provider-backed implementation should begin unless provider health passes or the user explicitly changes scope.

- [x] T011 [P] Add failing provider health redaction tests for configured endpoint/model status in `tests/unit/provider-health-cli.test.ts`
- [x] T012 [P] Add failing provider request builder tests for window, lens, domain, schema version, policy version, and correlation id in `tests/unit/window-extraction-provider.test.ts`
- [x] T013 [P] Add failing ProviderTrace persistence contract tests for parsed, rejected, and failed states in `tests/contract/provider-trace.contract.test.ts`
- [x] T014 [P] Add failing provider audit response contract tests for no secret leakage in `tests/contract/provider-audit.contract.test.ts`
- [x] T015 [P] Add failing provider worker boundary test proving only the external provider seam is replaceable in `tests/integration/provider-extraction-worker.test.ts`
- [x] T016 Define provider health result, provider failure state, parse status, raw output audit status, and provider audit summary schemas in `packages/contracts/src/v8/provider.ts`
- [x] T017 Add `window-extraction-orchestration` and `observation-validation` payload requirements for provider trace handoff in `packages/contracts/src/v8/jobs.ts`
- [x] T018 Export provider runtime contracts from `packages/contracts/src/index.ts`
- [x] T019 Extend provider request builder input types with AnalysisLens, target person context, schema version, policy version, and correlation id in `packages/ai/src/v8/window-extraction.ts`
- [x] T020 Add provider redaction and diagnostics helpers for health, request metadata, and errors in `packages/ai/src/v8/provider-trace.ts`
- [x] T021 Add typed provider runtime errors for unavailable, timeout, unauthorized, contract invalid, parse rejected, and trace persistence failure in `packages/ai/src/v8/provider.ts`
- [x] T022 Add ProviderTrace repository inputs and list filters to evidence repository interfaces in `packages/db/src/repositories/evidence-repository.ts`
- [x] T023 Verify ProviderTrace schema fields for trace status, audit status, retry count, token usage, latency, and redacted error in `packages/db/src/schema/evidence.ts`
- [x] T024 Add ProviderTrace migration coverage for missing trace/audit fields in `packages/db/src/migrations.ts`
- [x] T025 Add provider extraction worker dependency types for provider client, repositories, and task client in `apps/worker/src/jobs/window-extraction-orchestration.ts`
- [x] T026 Add provider audit route contract exports to evidence API contracts in `packages/contracts/src/v8/evidence-api.ts`
- [x] T027 Update module inventory for provider contract foundations in `packages/contracts/README.md`
- [x] T028 Update module inventory for AI provider foundations in `packages/ai/README.md`
- [x] T029 Update module inventory for DB provider trace foundations in `packages/db/README.md`
- [x] T030 Update module inventory for worker provider foundations in `apps/worker/README.md`

**Checkpoint**: Provider health, contracts, request builder inputs, ProviderTrace repository boundary, worker dependency seam, and audit contracts are ready for user-story implementation.

---

## Phase 3: User Story 1 - Verify Provider Readiness Before Extraction (Priority: P1) MVP

**Goal**: Configured provider health is checked before provider-backed implementation and reports endpoint/model status without exposing secrets.

**Independent Test**: Run provider health against active environment, verify healthy or typed unavailable state, and assert `TEXT_API_KEY` is redacted from output and persisted diagnostics.

### Tests for User Story 1

- [x] T031 [P] [US1] Add failing provider health command test for healthy endpoint/model redaction in `tests/unit/provider-health-cli.test.ts`
- [x] T032 [P] [US1] Add failing provider unavailable command test for missing env and unauthorized responses in `tests/unit/provider-health-cli.test.ts`
- [x] T033 [P] [US1] Add failing provider readiness API redaction test in `tests/contract/provider-readiness.contract.test.ts`
- [x] T034 [P] [US1] Add failing provider health timeout classification test in `tests/unit/provider-health-timeout.test.ts`

### Implementation for User Story 1

- [x] T035 [US1] Extend provider health script to inspect `.env` and `.env.local`, report endpoint/model status, and redact keys in `scripts/check-provider-health.mjs`
- [x] T036 [US1] Add reusable provider health helper and redacted diagnostics in `packages/ai/src/v8/provider.ts`
- [x] T037 [US1] Map provider health states into API provider config helpers in `apps/api/src/provider.ts`
- [x] T038 [US1] Expose provider readiness without secrets through API readiness or audit composition in `apps/api/src/app.ts`
- [x] T039 [US1] Ensure provider health failure blocks provider-backed worker startup in `apps/worker/src/index.ts`
- [x] T040 [US1] Update provider health quickstart instructions with the observed redacted command shape in `specs/003-provider-extraction-runtime/quickstart.md`
- [x] T041 [US1] Update AI module inventory for provider health helpers in `packages/ai/README.md`
- [x] T042 [US1] Update API module inventory for provider readiness behavior in `apps/api/README.md`
- [x] T043 [US1] Update worker module inventory for provider startup gate in `apps/worker/README.md`

**Checkpoint**: US1 proves provider readiness is a hard gate and diagnostic output is redacted.

---

## Phase 4: User Story 2 - Execute Window Extraction Through Worker Runtime (Priority: P1)

**Goal**: `window-extraction-orchestration` runs through BullMQ/Redis worker runtime, calls the configured provider seam, persists ProviderTrace, and enqueues observation-validation only after trace persistence.

**Independent Test**: Enqueue a real `window-extraction-orchestration` job using a provider boundary double at the external provider seam, run the worker, and verify ProviderTrace persistence plus observation-validation enqueue.

### Tests for User Story 2

- [x] T044 [P] [US2] Add failing request builder test for all five domains including EvidenceWindow, AnalysisLens, schema version, policy version, and correlation id in `tests/unit/window-extraction-provider.test.ts`
- [x] T045 [P] [US2] Add failing worker integration test for real BullMQ consume and ProviderTrace persistence in `tests/integration/provider-extraction-worker.test.ts`
- [x] T046 [P] [US2] Add failing observation-validation enqueue test after ProviderTrace persistence in `tests/integration/provider-extraction-continuation.test.ts`
- [x] T047 [P] [US2] Add failing no-enqueue-on-trace-persistence-failure test in `tests/integration/provider-extraction-persistence-failure.test.ts`
- [x] T048 [P] [US2] Add failing deterministic job id test for provider extraction and observation validation payloads in `tests/unit/queue-job-ids.test.ts`

### Implementation for User Story 2

- [x] T049 [US2] Implement enriched provider request builder with EvidenceWindow, AnalysisLens, target person, schema version, policy version, and correlation id in `packages/ai/src/v8/window-extraction.ts`
- [x] T050 [US2] Ensure Responses API request body follows `docs/reference/responseAPI_example/` in `packages/ai/src/v8/provider.ts`
- [x] T051 [US2] Implement provider extraction job payload parsing and deterministic job id helper updates in `packages/contracts/src/v8/jobs.ts`
- [x] T052 [US2] Implement Postgres ProviderTrace repository methods in `packages/db/src/repositories/postgres-evidence-repository.ts`
- [x] T053 [US2] Export Postgres evidence repository factory from `packages/db/src/repositories/index.ts`
- [x] T054 [US2] Implement worker provider extraction orchestration through repositories, provider client, and task client in `apps/worker/src/jobs/window-extraction-orchestration.ts`
- [x] T055 [US2] Register `window-extraction-orchestration` as runtime-backed provider queue in `apps/worker/src/worker.ts`
- [x] T056 [US2] Enqueue `observation-validation` only after ProviderTrace persistence succeeds in `apps/worker/src/jobs/window-extraction-orchestration.ts`
- [x] T057 [US2] Add provider extraction test fixtures for valid provider boundary output in `tests/fixtures/v8/provider/window-extraction.valid.json`
- [x] T058 [US2] Update contracts README for provider job payload changes in `packages/contracts/README.md`
- [x] T059 [US2] Update AI README for enriched request builder behavior in `packages/ai/README.md`
- [x] T060 [US2] Update DB README for Postgres ProviderTrace repository implementation in `packages/db/README.md`
- [x] T061 [US2] Update worker README for runtime-backed provider extraction queue in `apps/worker/README.md`

**Checkpoint**: US2 proves provider calls occur in worker runtime and successful trace persistence produces the next queue handoff.

---

## Phase 5: User Story 3 - Persist Provider Trace And Rejection Audit (Priority: P1)

**Goal**: Provider request metadata, raw-output audit status, parse status, schema version, retry count, token usage, and redacted errors are persisted and visible through audit behavior without secrets.

**Independent Test**: Process valid, unavailable, timeout, and contract-invalid provider results; verify ProviderTrace states and audit output without secret leakage.

### Tests for User Story 3

- [x] T062 [P] [US3] Add failing ProviderTrace repository integration test for parsed trace persistence in `tests/integration/provider-trace-persistence.test.ts`
- [x] T063 [P] [US3] Add failing rejected provider output persistence test in `tests/integration/provider-trace-rejection.test.ts`
- [x] T064 [P] [US3] Add failing provider unavailable and timeout audit-state test in `tests/integration/provider-trace-failures.test.ts`
- [x] T065 [P] [US3] Add failing audit route no-secret response test in `tests/contract/provider-audit.contract.test.ts`
- [x] T066 [P] [US3] Add failing `/test` audit page provider trace display test in `tests/e2e/test-audit.spec.ts`

### Implementation for User Story 3

- [x] T067 [US3] Implement ProviderTrace parsed, rejected, and failed state persistence in `packages/db/src/repositories/postgres-evidence-repository.ts`
- [x] T068 [US3] Persist provider response id, request id, endpoint/model reference, retry count, token usage, latency, parse status, and redacted error fields in `packages/db/src/schema/evidence.ts`
- [x] T069 [US3] Map provider unavailable, timeout, unauthorized, contract invalid, and parse rejection into persisted trace states in `apps/worker/src/jobs/window-extraction-orchestration.ts`
- [x] T070 [US3] Add provider trace audit list response schemas and filters in `packages/contracts/src/v8/evidence-api.ts`
- [x] T071 [US3] Expose provider trace audit summaries through workspace audit or provider-traces route in `apps/api/src/routes/audit.ts`
- [x] T072 [US3] Remove stateless provider-trace creation as the final runtime path and route it through persistence in `apps/api/src/routes/window-extractions.ts`
- [x] T073 [US3] Add provider audit loading and display without sample records in `/test` page in `apps/web/app/test/page.tsx`
- [x] T074 [US3] Update API route registry with provider audit route metadata in `apps/api/src/routes/index.ts`
- [x] T075 [US3] Update API README for provider trace audit persistence in `apps/api/README.md`
- [x] T076 [US3] Update web README for `/test` provider audit behavior in `apps/web/README.md`
- [x] T077 [US3] Update DB README for ProviderTrace audit fields in `packages/db/README.md`

**Checkpoint**: US3 proves provider traces and failures are persisted and visible without secret leakage.

---

## Phase 6: User Story 4 - Enforce Provider Output Boundaries (Priority: P2)

**Goal**: Strict provider output schemas reject PRD-forbidden fields and ensure raw provider output never becomes formal memory directly.

**Independent Test**: Run provider schema contract tests for all five domains with forbidden fields and assert invalid output creates no ObservationRecord or EvidenceRef.

### Tests for User Story 4

- [x] T078 [P] [US4] Add failing forbidden-field provider output tests across all five domains in `tests/contract/provider-output-forbidden-fields.contract.test.ts`
- [x] T079 [P] [US4] Add failing generated-id and unknown-field provider output tests in `tests/contract/provider-output-forbidden-fields.contract.test.ts`
- [x] T080 [P] [US4] Add failing contract-invalid output no ObservationRecord test in `tests/integration/provider-output-no-formal-evidence.test.ts`
- [x] T081 [P] [US4] Add failing malformed JSON parse rejection test in `tests/unit/window-extraction-provider.test.ts`
- [x] T082 [P] [US4] Add failing window-outside quote rejection handoff test in `tests/integration/provider-output-window-boundary.test.ts`

### Implementation for User Story 4

- [x] T083 [US4] Tighten fixed-domain provider output schemas and nested strictness in `packages/contracts/src/v8/provider.ts`
- [x] T084 [US4] Add explicit forbidden field detection and stable rejection reasons in `packages/ai/src/v8/window-extraction.ts`
- [x] T085 [US4] Ensure provider parser persists rejection state without creating EvidenceRef or ObservationRecord in `apps/worker/src/jobs/window-extraction-orchestration.ts`
- [x] T086 [US4] Ensure observation validation reads candidate data by ProviderTrace id rather than raw job payload in `apps/worker/src/jobs/observation-validation.ts`
- [x] T087 [US4] Add provider boundary fixture variants for forbidden fields in `tests/fixtures/v8/provider/forbidden-fields.json`
- [x] T088 [US4] Update contracts README for strict provider schema and forbidden fields in `packages/contracts/README.md`
- [x] T089 [US4] Update AI README for provider parse rejection behavior in `packages/ai/README.md`
- [x] T090 [US4] Update worker README for no-direct-formal-evidence provider boundary in `apps/worker/README.md`

**Checkpoint**: US4 proves provider output cannot bypass deterministic validation or create formal evidence directly.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Final provider validation, documentation freshness, and no-forbidden-token gates across the provider extraction slice.

- [x] T091 [P] Run targeted provider health tests in `tests/unit/provider-health-cli.test.ts` and `tests/unit/provider-health-timeout.test.ts`
- [x] T092 [P] Run targeted provider contract tests in `tests/contract/provider-output-forbidden-fields.contract.test.ts`, `tests/contract/provider-trace.contract.test.ts`, and `tests/contract/provider-audit.contract.test.ts`
- [x] T093 [P] Run targeted provider integration tests in `tests/integration/provider-extraction-worker.test.ts`, `tests/integration/provider-trace-persistence.test.ts`, and `tests/integration/provider-output-no-formal-evidence.test.ts`
- [x] T094 [P] Run targeted `/test` audit E2E validation in `tests/e2e/test-audit.spec.ts` if web audit UI changed
- [x] T095 Run `git status --short --branch` from repository root `.`
- [x] T096 Run `git diff --check` from repository root `.`
- [x] T097 Run `pnpm check:provider` from repository root `.` and record redacted result
- [x] T098 Run `pnpm typecheck` from repository root `.`
- [x] T099 Run `pnpm test` from repository root `.`
- [x] T100 Run `pnpm lint` from repository root `.`
- [x] T101 Run implementation-token scan `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i` from repository root `.`
- [x] T102 Verify README inventories are current for `apps/api/README.md`, `apps/worker/README.md`, `apps/web/README.md`, `packages/ai/README.md`, `packages/contracts/README.md`, and `packages/db/README.md`
- [x] T103 Record final provider health result, boundary doubles used, validation results, and remaining blockers in `specs/003-provider-extraction-runtime/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies, but provider-backed code edits stop if provider health fails.
- **Foundational (Phase 2)**: Depends on Setup and blocks all user stories.
- **US1 (Phase 3)**: Depends on Setup and Foundation; this is the MVP gate.
- **US2 (Phase 4)**: Depends on US1 provider health and verified queue runtime.
- **US3 (Phase 5)**: Depends on US2 worker and ProviderTrace persistence path.
- **US4 (Phase 6)**: Depends on Foundation and can start schema tests early, but final no-formal-evidence proof depends on US2/US3 runtime persistence.
- **Polish (Phase 7)**: Depends on desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: Must complete before provider-backed implementation continues.
- **US2 (P1)**: Requires DB Import Foundation and Queue Runtime complete or explicitly verified.
- **US3 (P1)**: Requires ProviderTrace repository and worker orchestration from US2.
- **US4 (P2)**: Strengthens provider schema boundaries and must pass before claiming final provider runtime.

### Within Each User Story

- Tests must be written and fail before implementation.
- Provider health before provider-backed edits.
- Contracts before route, worker, or repository consumers.
- ProviderTrace persistence before observation-validation enqueue.
- Audit and readiness output before completion report.
- README updates before completion report.

## Parallel Execution Examples

### US1

```text
Task: "T031 [P] [US1] Add failing provider health command test in tests/unit/provider-health-cli.test.ts"
Task: "T033 [P] [US1] Add failing provider readiness API redaction test in tests/contract/provider-readiness.contract.test.ts"
Task: "T034 [P] [US1] Add failing provider health timeout classification test in tests/unit/provider-health-timeout.test.ts"
```

### US2

```text
Task: "T044 [P] [US2] Add failing request builder test in tests/unit/window-extraction-provider.test.ts"
Task: "T045 [P] [US2] Add failing worker integration test in tests/integration/provider-extraction-worker.test.ts"
Task: "T048 [P] [US2] Add failing deterministic job id test in tests/unit/queue-job-ids.test.ts"
```

### US3

```text
Task: "T062 [P] [US3] Add failing ProviderTrace repository integration test in tests/integration/provider-trace-persistence.test.ts"
Task: "T064 [P] [US3] Add failing provider unavailable and timeout audit-state test in tests/integration/provider-trace-failures.test.ts"
Task: "T066 [P] [US3] Add failing /test audit page provider trace display test in tests/e2e/test-audit.spec.ts"
```

### US4

```text
Task: "T078 [P] [US4] Add failing forbidden-field provider output tests in tests/contract/provider-output-forbidden-fields.contract.test.ts"
Task: "T080 [P] [US4] Add failing contract-invalid output no ObservationRecord test in tests/integration/provider-output-no-formal-evidence.test.ts"
Task: "T082 [P] [US4] Add failing window-outside quote rejection handoff test in tests/integration/provider-output-window-boundary.test.ts"
```

## Implementation Strategy

### MVP First (US1 Only)

1. Complete Phase 1 and Phase 2.
2. Complete Phase 3 provider health and redaction behavior.
3. Stop and validate provider availability before any provider-backed worker code.

### Incremental Delivery

1. Foundation: provider contracts, trace boundary, request builder inputs, worker dependency seam.
2. US1: provider health gate.
3. US2: queued provider extraction runtime and validation enqueue.
4. US3: persisted ProviderTrace audit and `/test` visibility.
5. US4: strict output boundaries and no formal evidence bypass.
6. Polish: provider check, typecheck, tests, lint, token scan, README freshness.

### Parallel Team Strategy

After Foundation and US1 health gate, one developer can implement request builder and worker orchestration while another implements ProviderTrace repository persistence and a third builds audit/readiness tests. US4 schema tests can be written early, but final integration assertions should wait until ProviderTrace persistence is real.
