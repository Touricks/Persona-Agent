# Feature Specification: Provider Extraction Runtime

**Feature Branch**: `003-provider-extraction-runtime`

**Created**: 2026-06-27

**Status**: Draft

**Input**: User description: "Implement the provider extraction runtime gap
defined by docs/core after DB import and queue runtime are complete or
explicitly verified. Make provider-backed window extraction a real runtime path
with configured provider health checks, queued worker execution, persisted
provider traces, schema parsing, rejection/audit visibility, and no sample
output fallback in the final UX chain."

**Product And Design Sources**:

- `docs/prd/PRD_v8.md`
- `docs/prd/Appendix_v8.md`
- `docs/core/architecture/agent_v1.md`
- `docs/core/architecture/runtime_flow_v1.md`
- `docs/core/architecture/backend_v1.md`
- `docs/core/contracts/contract_mapping_v1.md`
- `docs/core/testing/test_strategy_v1.md`
- `docs/core/implementation/runbook_local_dev.md`
- `docs/reference/README.md`
- `docs/reference/responseAPI_example/`
- `docs/self-use/stage2_docs/queue_runtime_v1.md`

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Verify Provider Readiness Before Extraction (Priority: P1)

As a developer implementing provider-backed behavior, I need the configured
text provider to be checked before editing provider-backed runtime code so that
unavailable provider configuration blocks implementation rather than causing
sample-output or static JSON substitution.

**Why this priority**: Provider-backed extraction is the first external-model
slice. The constitution and docs/core require checking `TEXT_BASE_URL`,
`TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` before provider-backed work begins.

**Independent Test**: Run the provider health command against local `.env` or
`.env.local`, assert the endpoint/model status is reported, and assert the API
key is redacted from logs, readiness, and diagnostics.

**Acceptance Scenarios**:

1. **Given** valid provider environment variables, **When** provider health
   runs, **Then** it reports healthy status with endpoint/model identity and no
   secret values.
2. **Given** the provider is missing, unauthorized, or unreachable, **When**
   provider-backed implementation would start, **Then** the task pauses with a
   provider-unavailable blocker and does not use sample output.

---

### User Story 2 - Execute Window Extraction Through Worker Runtime (Priority: P1)

As an evidence pipeline operator, I need window-extraction orchestration to run
through BullMQ/Redis worker runtime so that provider calls happen off the API
request path and their side effects are persisted.

**Why this priority**: Runtime flow requires API validation, durable queue
handoff, worker/provider processing, provider trace persistence, and downstream
validation enqueue. Direct API parse routes do not prove provider runtime.

**Independent Test**: Enqueue a `window-extraction-orchestration` job with a
provider boundary double at the external provider seam, run a real worker path,
and verify ProviderTrace persistence plus observation-validation enqueue.

**Acceptance Scenarios**:

1. **Given** an EvidenceWindow, AnalysisLens, domain, schema version, and policy
   version, **When** the worker processes the job, **Then** the provider request
   includes the window, lens, domain schema, policy version, and correlation id.
2. **Given** a successful provider response that passes strict schema parsing,
   **When** provider trace persistence succeeds, **Then** the system enqueues
   observation-validation and does not create ObservationRecord directly.
3. **Given** provider trace persistence fails, **When** the worker handles the
   error, **Then** observation-validation is not enqueued.

---

### User Story 3 - Persist Provider Trace And Rejection Audit (Priority: P1)

As an evidence reviewer, I need provider request metadata, raw output audit
status, parse status, schema version, retry count, and redacted errors persisted
so that `/test` or audit surfaces can explain provider behavior without leaking
secrets.

**Why this priority**: Provider output is candidate/audit data only. Persistent
ProviderTrace rows are the required bridge between external generation and
deterministic validation.

**Independent Test**: Process valid, provider-unavailable, timeout, and
contract-invalid outputs; verify ProviderTrace rows record created, parsed,
rejected, or failed states and audit views expose redacted summaries.

**Acceptance Scenarios**:

1. **Given** provider output with forbidden fields, **When** schema parsing
   runs, **Then** the trace is rejected and no EvidenceRef or ObservationRecord
   is created.
2. **Given** provider timeout or provider unavailable, **When** the worker
   handles the error, **Then** it records or returns a typed provider-unavailable
   state without raw secret data.
3. **Given** a user opens `/test` provider audit, **When** trace status is
   displayed, **Then** request summary, raw-output audit status, parse status,
   and rejection reason are visible without secrets.

---

### User Story 4 - Enforce Provider Output Boundaries (Priority: P2)

As a maintainer of evidence-grounded memory, I need strict provider output
schemas to reject confidence, stability, generated ids, free dimensions, and
unknown fields so that raw provider output never becomes formal memory.

**Why this priority**: PRD v8 explicitly separates CandidateObservation from
EvidenceRef, ObservationRecord, PersonaDocument, aggregation, and Answer.

**Independent Test**: Run provider schema contract tests for all five domains
with forbidden fields and assert that invalid output is rejected before any
formal evidence record is created.

**Acceptance Scenarios**:

1. **Given** provider output containing `confidence`, `stability`, `timeScope`,
   free `dimension`, `subjectPersonId`, `status` inside CandidateObservation,
   generated ids, or unknown fields, **When** schema validation runs, **Then**
   the output is rejected.
2. **Given** valid CandidateObservation output, **When** provider parsing
   succeeds, **Then** the output is persisted as provider trace candidate data
   only and waits for observation validation.

### Edge Cases

- Provider health succeeds before implementation but the provider becomes
  unavailable during worker execution.
- Provider returns HTTP 200 with malformed JSON.
- Provider returns JSON matching an old schema version.
- Provider returns valid schema output with quotes outside the EvidenceWindow.
- Provider raw response includes fields that look like credentials or bearer
  tokens.
- Queue runtime retries a provider transient error and later succeeds.
- Provider contract failure persists rejection state but must not trigger
  observation-validation.
- Audit route is called for a workspace with no provider traces.
- Responses API `output_text` is null and text must be read from
  `output[].content[]`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST follow `docs/core/architecture/agent_v1.md`,
  runtime/backend/contracts/test docs, `docs/reference/`, and
  `queue_runtime_v1.md` for provider extraction implementation.
- **FR-002**: System MUST NOT generate full OpenAPI in this slice; behavior
  contracts come from `docs/core/contracts/contract_mapping_v1.md`.
- **FR-003**: Before editing provider-backed code, implementation MUST inspect
  `.env`/`.env.local` and run provider health for `TEXT_BASE_URL`,
  `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY`.
- **FR-004**: If the configured provider is unavailable, unauthorized, missing,
  or unreachable, implementation MUST pause and ask for user assistance.
- **FR-005**: Final runtime chain MUST NOT substitute sample provider output,
  canned persona data, or static JSON for real provider-backed behavior.
- **FR-006**: Unit/service tests MAY use a provider boundary double only at the
  external provider seam; internal modules, repositories, route handlers, job
  handlers, and persona-core policies MUST NOT be replaced in final chain tests.
- **FR-007**: Provider request builders MUST use EvidenceWindow, AnalysisLens,
  domain schema, schema version, policy version, target person context, and
  correlation id.
- **FR-008**: Provider request builders MUST follow the project Responses API
  reference under `docs/reference/responseAPI_example/`.
- **FR-009**: Provider output schemas MUST be strict and reject forbidden fields
  including `confidence`, `stability`, `timeScope`, free `dimension`,
  `subjectPersonId`, CandidateObservation `status`, generated ids, and unknown
  fields.
- **FR-010**: Provider raw output MUST be candidate/audit data only and MUST NOT
  be consumed directly by PersonaDocument, Answer, aggregation, EvidenceRef, or
  ObservationRecord.
- **FR-011**: ProviderTrace rows MUST persist request metadata, model/endpoint
  reference, response id/request id, evidence window id, domain, schema version,
  policy version, retry count, parse status, raw output audit state, token cost
  when available, and redacted error details.
- **FR-012**: Window extraction MUST execute through BullMQ/Redis worker runtime
  and not as a long-running API request.
- **FR-013**: Observation-validation MUST be enqueued only after provider trace
  persistence succeeds.
- **FR-014**: Provider unavailable, provider timeout, provider contract failure,
  and parse rejection MUST produce typed errors or persisted audit states.
- **FR-015**: `/test` or audit behavior MUST expose provider request summary,
  raw-output audit status, schema parse status, and rejection reason without
  secrets.
- **FR-016**: No `TODO`, `FIXME`, `stub`, `placeholder`, `mock`, `fake`, or
  `dummy` tokens may remain in implementation files under `apps/` or
  `packages/`.
- **FR-017**: Every changed direct module under `apps/` or `packages/` MUST
  update or verify its local README inventory in the same change.

### Key Entities *(include if feature involves data)*

- **ProviderHealthReport**: Redacted health result for configured
  `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and provider availability.
- **WindowExtractionCommand**: Queued command containing workspace, window,
  lens, domain, target person, schema version, policy version, and correlation
  id.
- **ProviderRequestEnvelope**: Responses API request body and redacted metadata
  generated from EvidenceWindow and AnalysisLens.
- **ProviderTrace**: Persisted request/response audit record for provider
  extraction.
- **ProviderParseResult**: Strict schema parsing result with candidate output or
  rejection reason.
- **ProviderFailureState**: Typed state for unavailable, timeout, contract
  invalid, parse rejected, or dependency failure.
- **ObservationValidationEnqueue**: Downstream queue command emitted only after
  ProviderTrace persistence succeeds.
- **ProviderAuditSummary**: Redacted view shown through `/test` or audit routes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Provider health check reports configured endpoint/model status and
  never prints `TEXT_API_KEY`.
- **SC-002**: Provider request builder tests prove window, lens, domain, schema
  version, policy version, and correlation id are included.
- **SC-003**: Provider output schema tests reject all PRD-forbidden fields and
  unknown fields across five domains.
- **SC-004**: Worker integration test persists ProviderTrace through Postgres
  while using a provider boundary double only at the external provider seam.
- **SC-005**: Contract-invalid provider output is rejected and does not create
  ObservationRecord or EvidenceRef.
- **SC-006**: Successful ProviderTrace persistence enqueues
  observation-validation.
- **SC-007**: Audit or `/test` route displays provider trace status without
  secrets.

## Assumptions

- DB Import Foundation and Queue Runtime are complete or explicitly verified
  before provider extraction implementation starts.
- Local runtime dependencies use this repository's Docker Compose Postgres on
  host `5433` and Redis on host `6380`.
- Provider runtime uses the Responses API client path in
  `packages/ai/src/v8/provider.ts` unless implementation discovers a documented
  contradiction.
- Existing chat-completions-compatible provider code remains legacy/supporting
  code unless a later task intentionally migrates it.
- Current executable manifest declares Node.js `>=24.14.0`, while docs/core
  still records the earlier Node.js `>=25` target; implementation should avoid
  Node 25-only APIs unless the runtime target is amended.
