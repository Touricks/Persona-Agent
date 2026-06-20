# Persona Agent Project Docs

Status: draft
Owner: Project team
Last Updated: 2026-06-20
Applies To: `person-agent`
Depends On: `../PRD.md`
Blocks: MVP implementation planning
Decision State: proposed

`PRD.md` is the current product source of truth. These docs define the working
architecture for the three-person MVP team and the folder ownership model for the
TypeScript Spec Kit implementation.

## Current Doc Map

- `ownership/team-ownership.md`: role owners, folder ownership, review rules.
- `ownership/change-policy.md`: how cross-boundary changes are proposed and reviewed.
- `architecture/module-map.md`: PRD modules mapped to `apps/` and `packages/`.
- `architecture/runtime-flow.md`: first-pass runtime sequence for the MVP demo.
- `contracts/state-machine.md`: workflow status contract shared by web, API, and worker.
- `data/persistence-boundary.md`: Postgres, cache, and future retrieval-store boundaries.
- `frontend/ui-governance.md`: MUI workflow and frontend ownership rules.
- `ai/retrieval-eval-boundary.md`: parser, extraction, answer policy, and eval ownership.
- `eval/demo-eval-plan.md`: demo fixtures and transfer-question audit plan.
- `decisions/ADR-0001-monorepo-ownership.md`: first architectural decision record.
- `decisions/ADR-0002-memory-document-boundary.md`: P0 Memory Document and future indexer boundary.

## Engineering Folder Model

`apps/` contains deployable runtime entrypoints:

- `apps/web`: Next.js Judgment Transfer Console.
- `apps/api`: Hono API and workflow orchestration.
- `apps/worker`: async parsing, extraction, retrieval, memory writing, and evaluation jobs.

`packages/` contains reusable boundaries shared by apps:

- `packages/contracts`: Zod schemas, DTOs, workflow statuses, answer modes.
- `packages/db`: Drizzle schema, migrations, database client, repositories.
- `packages/persona-core`: parser, evidence, attitude-card, retrieval, memory, and answer policy.
- `packages/ui`: reusable MUI components and workflow UI primitives.

Dependency direction should stay one-way:

```text
apps/* -> packages/*
packages/* -> never import from apps/*
```

## P0 Boundary

P0 is a Judgment Transfer Console:

```text
upload conversation
-> speaker-neutral timeline
-> role binding
-> attitude-card review
-> transfer answer with evidence boundaries
-> correction guidance
-> memory document update
```

Postgres is the source of truth for P0. Cache and queue infrastructure may support
runtime behavior, but cache is not a product fact source. Qdrant, Neo4j, GraphRAG,
and Python evidence-memory services are P1/P2 unless the MVP loop is already stable.
The P0 long-term memory layer is a Postgres-backed, LLM-written Memory Document
with schema-validated patches, source-linked entries, and a no-op MemoryIndexer
interface reserved for future vector or graph adapters.
