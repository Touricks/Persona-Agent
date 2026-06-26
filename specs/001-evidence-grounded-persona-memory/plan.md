# Implementation Plan: Evidence-Grounded Persona Memory Roadmap

**Branch**: `001-evidence-grounded-persona-memory` | **Date**: 2026-06-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-evidence-grounded-persona-memory/spec.md`

## Summary

Implement the Persona Agent v8 P0 roadmap as an evidence-grounded persona memory
pipeline: contracts freeze, import/canonical timeline, person binding and lens,
deterministic evidence windows, provider candidate extraction, critic and quote
validation, evidence indexing, cross-window aggregation, immutable snapshot
commits, PersonaDocument read models, audit UI, and persona-grounded answers.

The implementation remains contract-first and phase-gated. Each PRD phase maps
to independently testable slices with fixture, contract, audit, and read-model
gates before later phases consume the output.

## Technical Context

**Language/Version**: TypeScript 5.9, Node.js >=25

**Primary Dependencies**: pnpm 10.14.0, Next.js 15, React 19, Material UI 9,
Hono 4, Zod 4, Drizzle ORM, PostgreSQL, Redis, BullMQ, Pino, Vitest,
Playwright

**Storage**: PostgreSQL for durable source, canonical message, evidence,
observation, commit, snapshot, head, answer, and audit trace records. Redis and
BullMQ for runtime queues only.

**Testing**: Vitest for unit/contract/integration fixtures, Playwright for web
and audit UI, deterministic fixture suites for parser, evidence, aggregation,
commit, and answer gates.

**Target Platform**: Local TypeScript monorepo services with API on
`127.0.0.1:8787`, web on `127.0.0.1:3100`, Postgres on host `5433`, Redis on
host `6380`.

**Project Type**: Full-stack web application plus worker and shared packages.

**Performance Goals**: P0 records cost, token, latency, and retry metrics but
does not set hard latency SLOs until Beta. Phase gates prioritize correctness:
quote validation, dedupe, commit atomicity, reproducibility, and answer
boundedness.

**Constraints**: P0 must not add vector DB, graph DB, simulation engine, reward
training, DynamicContext, DerivedPersonalityView, selective source replay,
branch/rebase/cherry-pick/history rewrite, or nonessential compliance systems.

**Scale/Scope**: P0 covers one workspace pipeline from source import through
persona answer with evidence-backed auditability. P1 items remain deferred until
P0 ObservationRecord, commit, answer, and audit surfaces are stable.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- PASS - Docs/PRD source authority and reference routing: this plan uses
  `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, and references
  `docs/reference/` for Feishu and provider behavior.
- PASS - Evidence-first behavior: every phase either preserves canonical
  evidence, validates evidence, aggregates validated observations, or reads from
  immutable snapshots.
- PASS - Speaker-neutral normalization: Phase 1 preserves source speaker labels;
  Phase 2 performs user-confirmed binding and AnalysisLens role selection.
- N/A until implementation start - External model availability gate: no provider
  implementation starts in this planning step. Quickstart defines the blocking
  provider check before provider-backed tasks run.
- PASS - Product-level spec and contract-first delivery: Phase 0 freezes shared
  contracts before API, worker, DB, or UI code consumes them.
- PASS - MUI-first frontend delivery: UI phases require MUI controls, states,
  drawers, tables, and audit surfaces.
- PASS - Module README inventory discipline: tasks must include README freshness
  checks for every changed direct module under `apps/` or `packages/`.
- PASS - Testable demo quality gates: each roadmap phase has contract,
  fixture, audit, browser, or reproducibility gates.

## Project Structure

### Documentation (this feature)

```text
specs/001-evidence-grounded-persona-memory/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api-contracts.md
│   ├── job-contracts.md
│   ├── provider-contracts.md
│   └── ui-contracts.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/
├── api/
│   ├── src/
│   │   ├── routes/
│   │   ├── middleware/
│   │   └── observability/
│   └── README.md
├── web/
│   ├── app/
│   ├── src/
│   └── README.md
└── worker/
    ├── src/
    │   ├── jobs/
    │   └── observability/
    └── README.md

packages/
├── contracts/
│   ├── src/
│   └── README.md
├── db/
│   ├── src/
│   └── README.md
├── persona-core/
│   ├── src/
│   └── README.md
├── ai/
│   ├── src/
│   └── README.md
└── ui/
    ├── src/
    └── README.md

tests/
├── contract/
├── integration/
├── unit/
└── e2e/
```

**Structure Decision**: Keep the current TypeScript monorepo. `packages/*`
own reusable contracts, persistence, policy, provider, and UI helpers.
`apps/*` own runtime orchestration and user-facing surfaces.

## Roadmap Implementation Phases

| Phase | Focus | Primary Modules | Gate |
| --- | --- | --- | --- |
| 0 | Contracts freeze and quality harness | `packages/contracts`, `packages/persona-core`, tests | Contract tests pass |
| 1 | Import, parser, source evidence | `apps/api`, `apps/worker`, `packages/persona-core`, `packages/db`, `apps/web` | Import metrics pass |
| 2 | Person registry, speaker binding, lens, corrections | API, DB, web forms, persona-core policies | Unconfirmed speaker block pass |
| 3 | Evidence windows, provider contract, numeric guard | worker, ai, contracts, persona-core, `/test` raw output | Schema compliance pass |
| 4 | Quote validation and formal evidence records | persona-core, db, worker, API audit routes | Quote precision gate |
| 5 | CoreProfile v8 | contracts, persona-core, worker, db, UI read model | Core activation fixtures pass |
| 6 | DialogueProfile and DecisionProfile | ai, persona-core, worker, db, contracts | Domain boundary fixtures pass |
| 7 | RelationshipMemory and TopicMemory | ai, persona-core, worker, db, UI | Direction and contamination fixtures pass |
| 8 | Aggregation, snapshot commit, PersonaDocument | persona-core, db, worker, API | Atomicity and reproducibility pass |
| 9 | Profile UI, Evidence Drawer, Version History, `/test` | web, ui, API audit routes | Audit fixtures pass |
| 10 | Persona-grounded Answer and release hardening | API, worker, ai, persona-core, web, e2e | Answer commit coverage 100% |

## Complexity Tracking

No constitution violations are required. The roadmap is large, but complexity is
managed by phase gates and contract-first boundaries rather than by introducing
additional infrastructure.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | N/A | N/A |

## Post-Design Constitution Check

- PASS - Design artifacts keep `docs/prd/PRD_v8.md` and
  `docs/prd/Appendix_v8.md` as source authority.
- PASS - Contracts, jobs, provider behavior, UI surfaces, and quickstart
  validations are represented in this feature package.
- PASS - External provider availability remains a documented blocking
  quickstart step before implementation.
- PASS - Module README discipline is represented as a required task-generation
  rule and current modules already have README inventories.
