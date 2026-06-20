# ADR-0001: Monorepo Ownership Model

Status: accepted
Owner: Project team
Last Updated: 2026-06-19
Applies To: `person-agent`
Depends On: `../../PRD.md`
Blocks: parallel MVP implementation
Decision State: accepted

## Context

Persona Agent is restarting from `PRD.md` as an independent TypeScript Spec Kit
implementation. The P0 product is a Judgment Transfer Console with a three-person
MVP team.

The team needs folder boundaries that support parallel implementation without
splitting the product concepts incorrectly.

## Decision

Use deployable apps plus reusable packages:

```text
apps/
  web/
  api/
  worker/

packages/
  contracts/
  db/
  persona-core/
  ui/
```

Use three role owners:

- Frontend/Product Owner for the visible MUI workflow.
- Backend/Contracts/Data Owner for API, workflow state, contracts, Postgres, and runtime support.
- AI/Retrieval/Evaluation Owner for parser, evidence, extraction, answer policy, and demo eval.

Cache is not a separate P0 source-of-truth module. Cache and queue infrastructure
belong to runtime support and must be reconstructable from durable data.

## Consequences

- `apps/*` can start and deploy.
- `packages/*` cannot depend on `apps/*`.
- Shared schemas belong in `packages/contracts`.
- Durable data belongs in Postgres through `packages/db`.
- Evidence and answer policy belong in `packages/persona-core`.
- Visible workflow primitives belong in `packages/ui`.
- Future Qdrant, Neo4j, GraphRAG, or Python evidence-memory services remain P1/P2
  unless explicitly pulled into scope.
