# ADR-0001: v8 TypeScript Monorepo Ownership

Status: accepted
Owner: Project team
Last Updated: 2026-06-27
Applies To: `person-agent`
Depends On: `../prd/PRD_v8.md`
Decision State: accepted

## Context

Persona Agent v8 restarts as an evidence-grounded persona memory product. The
repository should retain the existing TypeScript monorepo shell while removing
the old product workflow.

## Decision

Keep deployable apps plus reusable packages:

```text
apps/
  web/
  api/
  worker/

packages/
  contracts/
  db/
  persona-core/
  ai/
  ui/
```

`packages/contracts` owns shared DTOs. `packages/db` owns durable persistence
shape. `packages/persona-core` owns deterministic evidence and validation policy.
`packages/ai` owns provider request helpers. `packages/ui` owns reusable MUI
surfaces.

## Consequences

- `apps/*` may depend on `packages/*`.
- `packages/*` must not depend on `apps/*`.
- Future P1/P2 integrations must not become P0 sources of truth without an
  explicit spec and contract update.
