# Implementation Plan: Provider Surface Registry

**Branch**: `005-provider-surface-registry` | **Date**: 2026-06-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/005-provider-surface-registry/spec.md`

## Summary

Create a focused `packages/provider-surface` workspace package that centralizes
provider-facing prompt templates, Responses API JSON schema definitions, and a
provider call registry for debugging and drift control. Keep
`packages/contracts` as the runtime DTO/Zod authority and keep `packages/ai` as
the provider client/request-builder package. Refactor current window extraction
and persona grounded answer builders to consume registry entries without adding
new provider capabilities or function/tool-calling runtime behavior.

## Technical Context

**Language/Version**: TypeScript 5.9, Node.js `>=24.14.0`, ESM workspace packages

**Primary Dependencies**: pnpm 10.14.0, Zod 4, Responses API provider helpers in `packages/ai`, runtime DTO parsers in `packages/contracts`

**Storage**: N/A. This slice does not add DB tables, migrations, Redis data, or durable state.

**Testing**: Vitest for unit/contract coverage; existing provider-focused tests under `tests/unit`, `tests/contract`, and `tests/integration`; `pnpm check:provider` before implementation touches provider-backed request builders.

**Target Platform**: Local TypeScript monorepo runtime used by API, worker, and tests.

**Project Type**: Private TypeScript monorepo package addition plus provider request-builder refactor.

**Performance Goals**: No runtime overhead beyond static registry lookups. Provider request body shape must remain equivalent for existing calls.

**Constraints**:

- No function/tool-calling runtime behavior in this slice.
- No provider prompt/schema literals remain hidden in AI request builder files when they belong to current provider-backed calls.
- `packages/provider-surface` must not import `apps/*`, `packages/ai`, `packages/contracts`, `packages/db`, or `packages/ui`; runtime parser references are registry strings.
- Runtime parsing remains in `packages/contracts` Zod schemas.
- Provider health is checked before implementation because this slice touches provider-backed request builders.

**Scale/Scope**:

- Registry covers six current provider surfaces:
  - `window_extraction.core`
  - `window_extraction.dialogue`
  - `window_extraction.decision`
  - `window_extraction.relationship`
  - `window_extraction.topic`
  - `persona_grounded_answer`
- No frontend route or DB change is planned.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- Docs/PRD source authority and reference routing: **PASS**. Product and provider constraints trace to `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, `docs/core/architecture/agent_v1.md`, and `docs/reference/responseAPI_example/`.
- Evidence-first behavior: **PASS**. This slice does not change evidence semantics; provider output remains candidate data and runtime parser/validator boundaries remain intact.
- Speaker-neutral normalization: **N/A**. No ingestion, parser, or speaker binding logic changes.
- External model availability gate: **PASS**. Implementation tasks must run `pnpm check:provider` before editing provider-backed request builders.
- Product-level spec and contract-first delivery: **PASS**. Registry contracts are documented in this feature before implementation. Existing DTO contracts remain in `packages/contracts`.
- MUI-first frontend delivery: **N/A**. No UI changes planned.
- Module README inventory discipline: **PASS**. Tasks must add `packages/provider-surface/README.md` and update `packages/ai/README.md`; root TS/package inventory changes are recorded in implementation summary.
- Testable demo quality gates: **PASS**. Plan identifies registry coverage, request builder reuse, parser authority, typecheck, lint, test, and provider health validation.

## Project Structure

### Documentation (this feature)

```text
specs/005-provider-surface-registry/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── provider-surface-registry-contract.md
│   └── package-boundary-contract.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/provider-surface/
├── README.md
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts
    ├── types.ts
    ├── registry.ts
    ├── prompts/
    │   ├── compiler.ts
    │   ├── index.ts
    │   ├── persona-grounded-answer.ts
    │   └── window-extraction-*.ts
    └── schemas/
        ├── index.ts
        ├── persona-answer-output.ts
        └── *-window-output.ts

packages/ai/
├── README.md
└── src/v8/
    ├── persona-answer.ts
    └── window-extraction.ts

packages/contracts/
├── README.md
└── src/v8/
    └── provider.ts

tests/
├── contract/
│   └── provider-surface-registry.contract.test.ts
└── unit/
    ├── persona-answer-provider.test.ts
    └── window-extraction-provider.test.ts

tsconfig.json
```

**Structure Decision**: Add `packages/provider-surface` because the provider surface is consumed by multiple runtime concerns: maintainers inspect it directly, `packages/ai` consumes it for request construction, and tests use it as the registry coverage source. Do not place this registry in `packages/ai` because the user explicitly needs a dedicated inspection surface and because `packages/ai` should remain provider-client/request-builder code rather than the only place where provider schemas are discoverable. Do not make `packages/provider-surface` depend on `packages/contracts`; the registry records parser references as strings and `packages/ai` owns the runtime import from contracts.

## Complexity Tracking

No constitution violations or complexity exceptions are required.

## Phase 0: Research

Research output is in [research.md](./research.md). Decisions resolved:

- `packages/provider-surface` is acceptable only as a narrow provider surface registry package.
- Provider JSON schemas are provider-facing artifacts; Zod runtime schemas remain in `packages/contracts`.
- Current runtime must keep Responses API JSON-schema structured output, not function/tool calling.
- Registry coverage tests are required to prevent drift.

## Phase 1: Design And Contracts

Design outputs:

- [data-model.md](./data-model.md)
- [contracts/provider-surface-registry-contract.md](./contracts/provider-surface-registry-contract.md)
- [contracts/package-boundary-contract.md](./contracts/package-boundary-contract.md)
- [quickstart.md](./quickstart.md)

## Post-Design Constitution Check

- Docs/PRD source authority and reference routing: **PASS**. Design explicitly references PRD/core/reference provider constraints.
- Evidence-first behavior: **PASS**. Registry records provider output surfaces only; ObservationRecord/EvidenceRef/PersonaDocument remain deterministic outputs from existing validation/commit code.
- Speaker-neutral normalization: **N/A**.
- External model availability gate: **PASS**. Quickstart and future tasks require `pnpm check:provider` before implementation.
- Product-level spec and contract-first delivery: **PASS**. Registry and package boundary contracts now exist under `contracts/`.
- MUI-first frontend delivery: **N/A**.
- Module README inventory discipline: **PASS**. Data model and quickstart require README updates for `packages/provider-surface` and `packages/ai`.
- Testable demo quality gates: **PASS**. Quickstart lists targeted and full validation commands.
