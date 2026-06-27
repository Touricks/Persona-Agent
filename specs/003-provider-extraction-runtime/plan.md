# Implementation Plan: Provider Extraction Runtime

**Branch**: `003-provider-extraction-runtime` | **Date**: 2026-06-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/003-provider-extraction-runtime/spec.md`

## Summary

Implement the provider extraction runtime slice after DB import and queue
runtime are complete or explicitly verified. The slice turns provider-backed
window extraction into a real worker path: provider health gate, Responses API
request builder, strict five-domain output parsing, ProviderTrace persistence,
typed failure/rejection states, downstream observation-validation enqueue, and
redacted `/test` or audit visibility.

This plan does not generate OpenAPI and does not implement deterministic
ObservationRecord acceptance. Provider output remains candidate/audit data only;
EvidenceRef, ObservationRecord, aggregation, PersonaDocument, and Answer stay
behind deterministic validation and later slices.

## Technical Context

**Language/Version**: TypeScript 5.9. Current executable manifest declares
Node.js `>=24.14.0`; docs/core still records Node.js `>=25`. Provider runtime
implementation should avoid Node 25-only APIs unless runtime target is amended.

**Primary Dependencies**: Hono 4, Zod 4, Drizzle/Postgres, Redis/BullMQ, Pino,
Vitest, Playwright if audit UI changes, and the existing Responses API client
under `packages/ai/src/v8/provider.ts`.

**Storage**: PostgreSQL persists ProviderTrace and provider audit status.
Redis/BullMQ transports `window-extraction-orchestration` and
`observation-validation` jobs. Provider raw output is persisted only as
candidate/audit data.

**Testing**: Vitest contract/unit/integration tests. Final provider runtime
chain tests use real internal modules/repositories/job handlers and may replace
only the external provider seam with a boundary double. Provider health smoke
uses configured `.env` / `.env.local`.

**Target Platform**: Local monorepo runtime with API on `127.0.0.1:8787`,
Postgres on host `5433`, Redis on host `6380`, and provider configured by
`TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, `TEXT_API_KEY`.

**Project Type**: Full-stack web application plus worker runtime and shared
packages.

**Performance Goals**: Correctness and auditability first. Provider queue local
default follows `queue_runtime_v1.md`: concurrency 1, timeout 180s, attempts 3
with provider-aware exponential backoff. Record latency, retry count, token
cost, schema version, and parse status for later tuning.

**Constraints**:

- Provider health must pass before provider-backed code edits.
- No sample provider output, canned persona data, or static JSON in final
  runtime chain.
- Provider boundary doubles are limited to the external provider seam in tests.
- Provider output cannot directly create EvidenceRef, ObservationRecord,
  PersonaDocument, aggregation output, or Answer.
- No full OpenAPI in this slice.
- No TODO/FIXME/stub/placeholder/mock/fake/dummy tokens in implementation files.

**Scale/Scope**: Complete provider extraction runtime for five-domain
EvidenceWindow extraction and ProviderTrace persistence. Observation validation
is only enqueued after trace persistence; deterministic validation/acceptance is
completed in a later slice.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- PASS - Docs/PRD source authority and reference routing: this plan depends on
  `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, `docs/core/*`,
  `docs/reference/README.md`, and `docs/reference/responseAPI_example/`.
- PASS - Evidence-first behavior: provider output is only candidate/audit data;
  formal evidence and memory remain deterministic validation outputs.
- PASS - Speaker-neutral normalization: provider extraction uses already-built
  EvidenceWindows and AnalysisLens; it does not bind source speakers.
- PASS - External model availability gate: implementation must inspect
  `.env`/`.env.local` and run configured provider health before provider-backed
  code edits.
- PASS - Contract-first delivery: provider output schemas, ProviderTrace,
  job payloads, and audit contracts are planned before runtime code consumes
  them.
- N/A - MUI-first frontend delivery: no frontend form changes are required.
  If `/test` UI is changed later, MUI governance applies.
- PASS - Module README inventory discipline: affected `apps/api`,
  `apps/worker`, `packages/ai`, `packages/contracts`, and `packages/db`
  READMEs must be updated during implementation.
- PASS - Testable demo quality gates: provider health, request builder,
  forbidden fields, trace persistence, unavailable state, enqueue, audit, and
  no-secret tests are specified.

## Project Structure

### Documentation (this feature)

```text
specs/003-provider-extraction-runtime/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── provider-runtime-contracts.md
    ├── provider-trace-contracts.md
    └── audit-contracts.md
```

### Source Code (repository root)

```text
apps/
├── api/
│   ├── src/routes/
│   ├── src/provider.ts
│   └── README.md
└── worker/
    ├── src/jobs/
    ├── src/runtime/
    └── README.md

packages/
├── ai/
│   ├── src/v8/provider.ts
│   ├── src/v8/window-extraction.ts
│   ├── src/v8/provider-trace.ts
│   └── README.md
├── contracts/
│   ├── src/v8/provider.ts
│   ├── src/v8/evidence-api.ts
│   ├── src/v8/jobs.ts
│   └── README.md
└── db/
    ├── src/schema/evidence.ts
    ├── src/repositories/evidence-repository.ts
    └── README.md

tests/
├── contract/
├── integration/
└── unit/
```

**Structure Decision**: Provider request construction and Responses API client
behavior belong to `packages/ai`. Strict provider output schemas and job
payloads belong to `packages/contracts`. ProviderTrace schema/repository
belongs to `packages/db`. Worker orchestration belongs to `apps/worker`; API
routes expose redacted readiness/audit behavior and do not run long provider
calls.

## Phase 0: Research Decisions

Phase 0 output is [research.md](./research.md). It resolves:

- Responses API client as provider integration path.
- Health gate and redacted diagnostics.
- Provider boundary double limitations.
- ProviderTrace persistence before downstream validation enqueue.
- Strict provider schema rejection and PRD-forbidden fields.
- Queue runtime dependency and implementation order.

## Phase 1: Design And Contracts

Phase 1 outputs:

- [data-model.md](./data-model.md)
- [contracts/provider-runtime-contracts.md](./contracts/provider-runtime-contracts.md)
- [contracts/provider-trace-contracts.md](./contracts/provider-trace-contracts.md)
- [contracts/audit-contracts.md](./contracts/audit-contracts.md)
- [quickstart.md](./quickstart.md)

## Provider Extraction Implementation Slices

| Slice | Scope | Primary Tests | Notes |
| --- | --- | --- | --- |
| PE0 | Preflight and provider health gate | Redacted provider health result | Blocks provider-backed edits if unhealthy |
| PE1 | Provider output contracts | Forbidden field rejection across five domains | No formal evidence creation |
| PE2 | Request builder | Window, lens, domain, schema/policy/correlation data included | Uses Responses API reference |
| PE3 | ProviderTrace schema/repository | Persist parsed/rejected/failed trace states | Redacted request/error metadata |
| PE4 | Worker orchestration | BullMQ job calls provider seam and persists trace | Requires queue runtime verified |
| PE5 | Downstream enqueue | Enqueue observation-validation after trace persistence | No enqueue on persistence failure |
| PE6 | Audit/readiness surface | `/test` or audit route reports trace status without secrets | API route does not call provider |
| PE7 | Validation gate | provider check, typecheck/test/lint scans, README updates | Completion report after gates |

## Runtime Flow For This Slice

```text
EvidenceWindow + AnalysisLens ready
-> queue_outbox or task client enqueues window-extraction-orchestration
-> worker builds Responses API JSON-schema request
-> configured provider returns raw output
-> worker persists ProviderTrace with redacted request metadata
-> strict domain schema parses or rejects raw output
-> parsed candidate data remains ProviderTrace audit data
-> observation-validation is enqueued only after ProviderTrace persistence
```

## Complexity Tracking

No constitution violations are required.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | N/A | N/A |

## Post-Design Constitution Check

- PASS - Design artifacts route provider protocol references through
  `docs/reference/responseAPI_example/`.
- PASS - Provider availability is an implementation blocker, not a warning.
- PASS - Provider output remains candidate/audit data only.
- PASS - Test plan uses provider boundary doubles only at the external provider
  seam and keeps internal modules real for final chain tests.
- PASS - README freshness and no sample-output/no forbidden-token validation are
  explicit completion gates.
