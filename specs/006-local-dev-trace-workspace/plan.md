# Implementation Plan: Local Developer Trace Workspace

**Branch**: `006-local-dev-trace-workspace` | **Date**: 2026-06-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/006-local-dev-trace-workspace/spec.md`

## Summary

Add an opt-in local developer trace workspace that writes model-call JSONL records
and dialogue normalization snapshots under a user-selected
`{workspace}/.persona/` directory. The design treats this as a developer
observability sidecar, not as a replacement for PRD-defined Postgres
`ProviderTrace`, `AnswerTrace`, or `/test` audit state. Pino remains the
structured JSONL writer for model-call events, while dialogue snapshots are
filesystem artifacts written through a dedicated local trace package.

## Technical Context

**Language/Version**: TypeScript 5.9, Node.js `>=24.14.0`, ESM workspace packages

**Primary Dependencies**: pnpm 10.14.0, Pino 9.9.0, Node `fs/promises`, existing provider request/result types in `packages/ai`, existing import DTOs in `packages/contracts`

**Storage**: Local filesystem under `{selectedWorkspace}/.persona/trace/` and `{selectedWorkspace}/.persona/dialogue/`; existing Postgres audit tables remain authoritative for product audit

**Testing**: Vitest unit and integration tests with temporary directories; existing provider/answer/import tests to prove no product audit regression; `pnpm check:provider` before implementation touches provider-backed call paths

**Target Platform**: Local development API and worker runtime on macOS/Linux-compatible Node filesystem APIs

**Project Type**: TypeScript monorepo package addition plus API/worker integration

**Performance Goals**:

- JSONL append must add negligible overhead compared with provider latency.
- Local trace disabled mode must be effectively a no-op.
- Concurrent model-call records must remain valid one-line JSON records.

**Constraints**:

- Local trace is disabled by default and must be explicitly enabled.
- No standalone local trace schema version is introduced in this slice.
- No new prompt/schema versions are created by default; trace records use existing `providerSurfaceId`, `promptTemplateId`, `jsonSchemaId`, `schemaName`, and policy identifiers.
- Local trace files are developer-only artifacts and do not replace `provider_traces`, `answer_traces`, or `/test` audit APIs.
- Secrets, API keys, Authorization headers, provider credentials, and local env values must be redacted.
- `packages/ai` must not directly own filesystem writes; runtime layers inject a trace sink or call the local trace package after provider/import operations.
- Dialogue snapshots may contain private source text and are opt-in local artifacts only.

**Scale/Scope**:

- Initial model-call trace covers provider-backed window extraction and persona grounded answer paths.
- Initial dialogue snapshot covers source import/normalization paths for `feishu_txt` and `jsonl`.
- No browser directory picker or frontend settings UI in this slice unless a later spec requests it.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- Docs/PRD source authority and reference routing: **PASS**. PRD/core define product audit trace; this plan explicitly scopes local `.persona/` artifacts as developer observability and references `docs/reference/` for Feishu/provider behavior.
- Evidence-first behavior: **PASS**. Local trace records are debug copies only and do not create EvidenceRef, ObservationRecord, PersonaDocument, or answer claims.
- Speaker-neutral normalization: **PASS**. Dialogue snapshots record canonical normalization output without assigning roles beyond existing parser/binding behavior.
- External model availability gate: **PASS**. Implementation tasks must run `pnpm check:provider` before editing provider-backed call paths.
- Product-level spec and contract-first delivery: **PASS**. Local trace file contracts are documented before implementation.
- MUI-first frontend delivery: **N/A**. No frontend UI is planned for this slice.
- Module README inventory discipline: **PASS**. Future implementation tasks must update README inventories for `packages/local-trace`, `apps/api`, `apps/worker`, and any other touched module.
- Testable demo quality gates: **PASS**. Quickstart identifies temp-directory trace validation, JSONL validity, redaction, disabled-mode, and product audit regression checks.

## Project Structure

### Documentation (this feature)

```text
specs/006-local-dev-trace-workspace/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── local-trace-file-contract.md
│   └── runtime-integration-contract.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/local-trace/
├── README.md
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts
    ├── config.ts
    ├── paths.ts
    ├── redaction.ts
    ├── model-call-trace.ts
    └── dialogue-snapshot.ts

apps/api/
├── README.md
└── src/
    ├── env.ts
    └── routes/
        ├── persona-answers.ts
        └── sources.ts

apps/worker/
├── README.md
└── src/
    ├── env.ts
    ├── worker.ts
    └── jobs/
        └── window-extraction-orchestration.ts

tests/
├── contract/
│   └── local-trace-file-contract.test.ts
├── integration/
│   └── local-trace-runtime.integration.test.ts
└── unit/
    ├── local-trace-paths.test.ts
    ├── local-trace-redaction.test.ts
    └── dialogue-snapshot-writer.test.ts
```

**Structure Decision**: Add `packages/local-trace` rather than extending
`packages/ai` or `packages/provider-surface`. The feature is filesystem
developer observability, not provider request construction or provider surface
definition. API and worker runtime code should decide when to record trace
events and snapshots, while `packages/local-trace` owns path safety, redaction,
JSONL append, Pino destination setup, and dialogue artifact writing.

## Complexity Tracking

No constitution violations or complexity exceptions are required.

## Phase 0: Research

Research output is in [research.md](./research.md). Decisions resolved:

- Local trace is a developer sidecar, not PRD product audit persistence.
- Pino should write model-call JSONL, but dialogue snapshots should be artifact files.
- Trace records should use existing provider surface/schema identifiers rather than adding a new trace schema version.
- Local trace must be opt-in and secret-redacted.

## Phase 1: Design And Contracts

Design outputs:

- [data-model.md](./data-model.md)
- [contracts/local-trace-file-contract.md](./contracts/local-trace-file-contract.md)
- [contracts/runtime-integration-contract.md](./contracts/runtime-integration-contract.md)
- [quickstart.md](./quickstart.md)

## Post-Design Constitution Check

- Docs/PRD source authority and reference routing: **PASS**. Design preserves PRD/core product trace authority and cites `docs/reference/README.md`, `docs/reference/input_example/feishu_input.txt`, and `docs/reference/responseAPI_example/`.
- Evidence-first behavior: **PASS**. Local artifacts do not create persona claims.
- Speaker-neutral normalization: **PASS**. Snapshots mirror canonical messages only.
- External model availability gate: **PASS**. Quickstart requires provider health before provider-backed implementation validation.
- Product-level spec and contract-first delivery: **PASS**. File and runtime integration contracts exist.
- MUI-first frontend delivery: **N/A**.
- Module README inventory discipline: **PASS**. Future tasks must update README inventories.
- Testable demo quality gates: **PASS**. Quickstart includes target and full validation commands.
