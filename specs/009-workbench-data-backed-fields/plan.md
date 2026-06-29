# Implementation Plan: Workbench Data-Backed Fields

**Feature Identifier**: `009-workbench-data-backed-fields` | **Date**: 2026-06-28 | **Spec**: [spec.md](/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/specs/009-workbench-data-backed-fields/spec.md)

**Input**: Feature specification from `/specs/009-workbench-data-backed-fields/spec.md`

## Summary

Move the formal persona workbench from browser-side manual DTO assembly to backend-owned, PRD v8 data-backed read models and orchestration. The answer workbench exposes the user's question as the only free custom business text input; commit, source, evidence, policy, provider, observation, snapshot, and document state are resolved from repositories, selectors, read-only panels, and service actions. Low-level manual fixtures remain only in explicit `/test` or developer-audit surfaces.

## Technical Context

**Language/Version**: TypeScript 5.9, Node.js >=24.14.0

**Primary Dependencies**: Next.js 15.4, React 19.1, MUI 9.1, Hono 4.9, Zod 4, Drizzle ORM 0.44, BullMQ 5.58

**Storage**: PostgreSQL via `packages/db`; Redis/BullMQ for runtime queues when orchestration touches worker jobs

**Testing**: Vitest, Playwright, `tsc -b`, ESLint, contract/integration/browser tests

**Target Platform**: Local TypeScript monorepo with API on `127.0.0.1:8787`, web on `127.0.0.1:3100`, Postgres on `5433`, Redis on `6380`

**Project Type**: Web application plus API, shared contracts, persona-core services, and persistence repositories

**Performance Goals**: Workbench readiness read should be interactive for local P0 data sizes; avoid provider calls in readiness reads; provider-backed actions remain explicit asynchronous operations.

**Constraints**: PRD v8 evidence boundaries, no browser-side formal memory synthesis, external provider gate before provider-backed implementation, MUI-first forms, README updates for changed modules, no mock final chain.

**Scale/Scope**: P0 formal persona profile and answer workbench; `/test` audit pages remain developer-only fixture surfaces.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- Docs/PRD source authority and reference routing: PASS. The plan is anchored to `docs/prd/PRD_v8.md` sections 7, 11.1-11.4, 16.7, 16.8, and the active constitution.
- Evidence-first behavior: PASS. The feature removes manual evidence/profile synthesis from formal UI and requires repository-backed EvidenceRef, ObservationRecord, PersonaSnapshot, and PersonaDocument state.
- Speaker-neutral normalization: PASS. Source speakers remain unresolved until binding modules provide confirmed, unknown, or ignored status.
- External model availability gate: PASS for planning. Provider-backed implementation must inspect `.env` / `.env.local` and test referenced `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` before coding provider-backed actions.
- Product-level spec and contract-first delivery: PASS. Phase 1 defines shared workbench contracts before route or UI implementation.
- MUI-first frontend delivery: PASS. New or changed formal workbench controls use MUI selectors, tables, alerts, disabled/loading/empty/error states, and accessible selection patterns.
- Module README inventory discipline: PASS. Implementation tasks must update README files for every changed direct module under `apps/*` and `packages/*`.
- Testable demo quality gates: PASS. Quickstart identifies typecheck, lint, unit, integration, browser, provider, and field-governance scans.

## Project Structure

### Documentation (this feature)

```text
specs/009-workbench-data-backed-fields/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── workbench-api.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/api/
├── README.md
└── src/
    ├── app.ts
    ├── routes/
    │   ├── workbench.ts
    │   ├── persona.ts
    │   ├── persona-answers.ts
    │   ├── evidence-windows.ts
    │   └── observations.ts
    └── services/
        └── workbench-readiness.ts

apps/web/
├── README.md
└── app/
    ├── persona/[personId]/page.tsx
    ├── persona/[personId]/answer/page.tsx
    ├── persona/[personId]/versions.tsx
    ├── persona/[personId]/evidence-drawer.tsx
    ├── bindings/page.tsx
    └── test/evidence/page.tsx

packages/contracts/
├── README.md
└── src/v8/
    ├── workbench-api.ts
    ├── persona-answer-api.ts
    ├── persona-api.ts
    ├── evidence-api.ts
    └── index.ts

packages/db/
├── README.md
└── src/repositories/
    ├── import-repository.ts
    ├── identity-repository.ts
    ├── evidence-repository.ts
    └── persona-repository.ts

packages/persona-core/
├── README.md
└── src/
    ├── answer/
    ├── evidence/
    ├── identity/
    └── snapshot/

tests/
├── contract/
├── integration/
└── e2e/
```

**Structure Decision**: Use the existing monorepo boundaries. Add shared workbench contracts in `packages/contracts`, backend readiness/orchestration in `apps/api`, repository reads in `packages/db` only if missing, and formal UI changes in `apps/web`. Keep `/test` audit code isolated under `apps/web/app/test`.

## Complexity Tracking

No constitution violations are currently justified for this plan.

## Phase 0 Research

Completed in [research.md](/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/specs/009-workbench-data-backed-fields/research.md).

Research conclusions:

- Formal workbench pages should consume backend read models and orchestration actions, not construct PRD v8 DTOs in browser code.
- `personaCommitId` is a selector value from PersonaHead/Version History, not a text field.
- Answer mode is output/policy state, not a formal user input.
- Low-level fixture endpoints and manual fields can remain only under `/test` or explicitly named developer-audit routes.
- MUI `Select`, `Table`, `Alert`, `Skeleton` or progress states, disabled actions, and read-only details are sufficient without adding a new grid dependency.

## Phase 1 Design

Completed artifacts:

- [data-model.md](/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/specs/009-workbench-data-backed-fields/data-model.md)
- [contracts/workbench-api.md](/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/specs/009-workbench-data-backed-fields/contracts/workbench-api.md)
- [quickstart.md](/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/specs/009-workbench-data-backed-fields/quickstart.md)

Design decisions:

- Introduce `WorkbenchReadiness` as a backend read model that aggregates source import, binding, lens, evidence, provider, observation, commit, document, and answer readiness.
- Introduce `WorkbenchFieldBinding` so tests can assert that formal UI fields are backed by modules and that only `question` is editable free text.
- Replace manual formal profile build inputs with module status panels, backend-provided selectors, and explicit blocked states.
- Keep existing low-level routes available for contract tests, but add production workbench routes for readiness, evidence trace, and data-backed commit runs.
- Preserve existing `POST /api/workspaces/:workspaceId/persona-answers` as the answer execution endpoint while formal UI submits only question plus backend-selected person/commit selector state.

## Constitution Check After Phase 1

- Docs/PRD source authority and reference routing: PASS. Contracts and data model map fields to PRD v8 modules and do not add prompt/schema versions.
- Evidence-first behavior: PASS. Formal UI cannot type unsupported evidence; readiness and trace data come from stored modules.
- Speaker-neutral normalization: PASS. Binding state is reported as prerequisite state before extraction/commit.
- External model availability gate: PASS with implementation condition. Provider-backed code tasks must run provider health checks first.
- Product-level spec and contract-first delivery: PASS. `contracts/workbench-api.md` defines route and UI governance shapes before implementation.
- MUI-first frontend delivery: PASS. Quickstart and task inputs require MUI controls and states for the changed forms.
- Module README inventory discipline: PASS. Affected module READMEs are in implementation scope.
- Testable demo quality gates: PASS. Quickstart includes field scans, contract tests, integration tests, browser checks, and standard validation commands.
