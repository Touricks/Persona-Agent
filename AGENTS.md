## Implementation Boundary

Code under this `person-agent/` directory is an independent TypeScript Spec Kit
implementation. Treat it as separate from the parent repository's Python,
GraphRAG, Neo4j, Qdrant, and legacy memory/persona modules unless the user
explicitly asks to integrate with parent-directory code.

Parent-directory docs such as `../docs/arc_v1.md` may provide historical product
context, but they are not implementation authority for this subproject's
runtime, package structure, tests, or API contracts.

## Frontend UI Governance

Before changing frontend forms, read `.specify/memory/constitution.md`. New or
materially changed form surfaces must use Material UI (MUI) components for
controls, menus, click/loading/error states, and drag-and-drop behavior when
users transfer, reorder, or compare form items.

When the user mentions planning for this project, start from `PRD.md` before
older Spec Kit, GraphRAG, or parent-directory implementation notes.

## Service Startup Requirements

This project owns its local runtime dependencies. Before starting API, worker,
or web services, start this repository's Docker Compose services from the
`person-agent/` root:

```bash
docker compose up -d postgres redis
```

Verify `docker compose ps` shows `person-agent-postgres-1` on host port `5433`
and `person-agent-redis-1` on host port `6380`. Do not treat external Docker
Compose projects such as `infra` as this project's Postgres or Redis, and do
not point this project at `localhost:5432` or `localhost:6379` unless the user
explicitly asks to share external infrastructure.

Runtime startup should read the root `.env.local`. The expected local service
ports are:

- API: `http://127.0.0.1:8787`
- Web: `http://127.0.0.1:3100` when port `3000` is already occupied
- Postgres: `postgres://persona_agent:persona_agent@localhost:5433/persona_agent`
- Redis: `redis://localhost:6380`

When starting services from Codex or another non-interactive runner, use a
persistent process manager such as `screen` for API/Web sessions. Plain
`nohup`/background jobs may exit after the tool command ends. Write logs under
`runtime/dev-logs/`, then verify both `curl http://127.0.0.1:8787/health` and
`curl -I http://127.0.0.1:3100` before reporting that the server is running.

## E2E Provider Testing

For future end-to-end tests, if the API runtime `.env.local` has a healthy
`TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` provider configuration,
tests MUST use that provided interface. Do not silently fall back to hardcoded
mock provider responses. If the configured interface is missing or unhealthy,
provider-backed E2E tests must skip or fail with an explicit
provider-unavailable reason.

<!-- SPECKIT START -->
There is no active Spec Kit implementation plan after the v0_0626 cleanup.
Start planning from `PRD.md` and `docs/prd/Appendix_v8.md`, then create the next
feature package at `specs/003-evidence-grounded-persona-memory/` before
implementation.
<!-- SPECKIT END -->
