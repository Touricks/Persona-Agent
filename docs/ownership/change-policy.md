# Change Policy

Status: active
Owner: Project team
Last Updated: 2026-06-27
Applies To: `person-agent`
Depends On: `team-ownership.md`
Decision State: accepted

## Order Of Work

For cross-boundary v8 features:

1. Update `docs/prd/PRD_v8.md` or `docs/prd/Appendix_v8.md` only when product intent changes.
2. Generate or update the active Spec Kit package.
3. Freeze `packages/contracts` shapes before API, worker, DB, or UI code uses them.
4. Add deterministic policy in `packages/persona-core`.
5. Add persistence in `packages/db`.
6. Add API/worker orchestration.
7. Add MUI UI surfaces and audit views.
8. Add contract, integration, browser, or eval checks appropriate to the slice.

## Contract Rule

If two runtimes need the same shape, it belongs in `packages/contracts`. Runtime
code must not invent parallel DTOs for shared v8 concepts.

## Runtime Rule

Postgres is the durable source of truth for P0. Redis and queues support runtime
execution only. Vector, graph, simulation, and external memory runtimes remain
outside P0 unless a later spec explicitly reopens them.
