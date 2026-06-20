# Implementation Plan: Judgment Transfer Console MVP

**Branch**: `main` (setup returned no feature branch) | **Date**: 2026-06-19 | **Spec**: `specs/001-evidence-persona-prd/spec.md`

**Input**: Feature specification from `specs/001-evidence-persona-prd/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command. See `.specify/templates/plan-template.md` for the execution workflow.

## Summary

Build the P0 Judgment Transfer Console: users create a persona learning workspace,
upload a real `.txt` transcript, review a speaker-neutral canonical timeline,
bind speakers to product roles, review evidence-backed attitude cards, ask a new
transfer question, inspect citations and answer mode, and save correction
guidance. Long-term memory for P0 is an LLM-written, Postgres-versioned Memory
Document derived from reviewed cards, correction guidance, and evidence gaps.

Technical approach: keep the independent TypeScript monorepo shell with Next.js
web, Hono API, worker jobs, shared Zod contracts, Drizzle/Postgres persistence,
MUI form surfaces, and deterministic persona policy in `packages/persona-core`.
Postgres is the P0 source of truth and retrieval substrate. Memory entries expose
`embeddingText` and optional `graphHints`, but the P0 `MemoryIndexer` adapter is
no-op; Qdrant, Neo4j, GraphRAG, and parent Python modules remain deferred.

## Technical Context

**Language/Version**: TypeScript 5.9 on Node.js 22.x

**Primary Dependencies**: Next.js 15, React 19, MUI 9, Hono 4, Zod 4,
Drizzle ORM, pg, BullMQ, Pino, Ark-compatible LLM provider boundary

**Storage**: Postgres via Drizzle for P0 product truth; queue/cache runtime
support must be reconstructable from durable records; Memory Document versions
and Memory Entries are persisted in Postgres

**Testing**: Vitest for unit/integration/contract checks; Playwright for browser
and MUI workflow checks; small manual/fixture eval set for transfer answer and
memory audit

**Target Platform**: Local web demo and Node server processes

**Project Type**: TypeScript monorepo web application with API, worker, and
shared packages

**Performance Goals**: Prepared transcript demo completes import, binding, and
card review in 10 minutes or less; 80%+ reasonable transfer questions return
`direct`, `applied`, or `bounded`; 90%+ supported answer claims cite evidence
span or attitude card

**Constraints**: Evidence-first behavior; speaker-neutral normalization before
binding; MUI form interaction standard; contracts before cross-runtime use;
no parent-directory Python/GraphRAG/Neo4j/Qdrant integration for P0; MemoryIndexer
must be interface-first with no-op P0 adapter

**Scale/Scope**: Three-person, three-week P0 demo; one private persona learning
workspace at a time is acceptable; prepared WeChat/Feishu/meeting transcript
fixtures, at least 10 transfer questions, and source-linked memory entries for
feedback/correction validation

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

Record PASS, FAIL, N/A, or EXCEPTION for each applicable constitution gate:

- PASS - Evidence-first behavior: spec requires citations, bounded/no-answer
  behavior, immutable source evidence, structured corrections, and source-linked
  Memory Document entries.
- PASS - Speaker-neutral normalization: spec and contracts block product-role
  assignment before user binding.
- PASS - Product-level spec and contract-first delivery: shared API, job, UI,
  and data shapes are planned under `contracts/` before implementation tasks.
- PASS - Material UI form interaction standard: plan requires MUI for workspace,
  upload, binding, card review, transfer question, evidence, and correction
  surfaces, including `/test` Memory Document audit surfaces.
- PASS - Testable demo quality gates: quickstart, eval plan, contract docs, and
  Playwright/Vitest validation are included.

Any FAIL or EXCEPTION MUST be listed in Complexity Tracking with mitigation or
follow-up tasks.

## Project Structure

### Documentation (this feature)

```text
specs/001-evidence-persona-prd/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
apps/
├── web/                 # Next.js Judgment Transfer Console
├── api/                 # Hono routes and workflow orchestration
└── worker/              # async parser, extraction, memory, retrieval, eval jobs

packages/
├── contracts/           # Zod schemas, DTOs, workflow statuses, answer modes
├── db/                  # Drizzle schema, migrations, repositories
├── persona-core/        # parser/evidence/card/memory/retrieval/answer policies
└── ui/                  # reusable MUI workflow primitives

tests/
├── contract/            # API/job/schema contract checks
├── integration/         # API, DB, worker, and frontend integration checks
├── e2e/                 # Playwright workflow checks
└── unit/                # deterministic policy and parser checks
```

**Structure Decision**: Use the existing `apps/*` deployable runtime entrypoints
and `packages/*` shared boundaries documented in `docs/architecture/module-map.md`.
`apps/*` may depend on `packages/*`; `packages/*` must not depend on `apps/*`.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No constitution violations or exceptions.

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --------- | ---------- | ------------------------------------ |

## Phase 0 Research Output

Generated `research.md` with decisions for:

- TypeScript-only P0 product shell.
- `apps/` deployable runtimes and `packages/` shared boundaries.
- Zod contracts as the source runtime shape boundary.
- Postgres/Drizzle as P0 source of truth and retrieval substrate.
- Cache and queue as reconstructable runtime support.
- LLM-written Memory Document as P0 long-term memory, with validated Memory Patch
  application and no-op MemoryIndexer adapter.
- MUI form interaction governance.
- Evidence-first retrieval and answer modes.
- Small fixture eval set for demo readiness.

No unresolved clarification items remain.

## Phase 1 Design Output

Generated:

- `data-model.md`
- `contracts/api-contracts.md`
- `contracts/job-contracts.md`
- `contracts/ui-contracts.md`
- `quickstart.md`

## Post-Design Constitution Check

- PASS - Evidence-first behavior: data model preserves immutable source evidence,
  evidence spans, reviewed cards, answer modes, citations, corrections, and
  evidence gaps. Memory Document entries preserve source links and version
  history.
- PASS - Speaker-neutral normalization: spec, data model, job contract, and API
  contract all prohibit product role assignment during normalization.
- PASS - Product-level spec and contract-first delivery: shared API, job, and UI
  contracts are generated before implementation tasks, including memory contracts.
- PASS - Material UI form interaction standard: UI contract requires MUI for all
  P0 form and review surfaces.
- PASS - Testable demo quality gates: quickstart and eval plan define Vitest,
  Playwright, manual demo, transfer-question audit, and Memory Document audit
  gates.
