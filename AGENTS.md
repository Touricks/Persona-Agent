## Project Boundary

This `person-agent/` directory is an independent TypeScript Spec Kit monorepo.
Treat parent-directory Python, GraphRAG, Neo4j, Qdrant, and legacy persona
modules as historical context only unless the user explicitly asks to integrate
with them.

## Source Of Truth

Product planning starts from `docs/prd/PRD_v8.md` and
`docs/prd/Appendix_v8.md`. The root `PRD.md` has been removed and must not be
recreated. Runtime, package, test, and API decisions must follow this repository
and `.specify/memory/constitution.md`.

Feishu input examples, transcript input conventions, and external API calling
examples live under `docs/reference/`. Read the relevant reference files before
editing ingestion, parser, provider, or API-call behavior.

Unless explicitly requested, do not create new prompt or schema versions; reuse
the current versioned surfaces and record existing identifiers when traceability
is needed.

## Export Documentation Workspace

`docs/export/` is a documentation staging area for building a more complete
target project documentation package before any migration back into canonical
project docs. Work in this directory is judged by target documentation quality:
completeness, accuracy, internal consistency, and implementability.

Do not reduce export documentation scope just because the current implementation
is incomplete. When export docs discuss implementation status, clearly separate
`target standard`, `current implementation`, and `known gaps`.

Product commitments belong under `docs/export/product/`. Technical standards,
contracts, architecture notes, and implementation-facing specifications belong
under `docs/export/specs/`. Changes under `docs/export/` do not replace
`docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, or accepted Spec Kit artifacts
unless the user explicitly requests that migration.

## External Provider Gate

Before starting implementation tasks, inspect the active `.env` / `.env.local`
provider settings and test every referenced external model endpoint. At minimum,
provider-backed work must verify `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and
`TEXT_API_KEY` when present or required. If any required provider is missing,
unhealthy, unauthorized, or unreachable, pause implementation and ask the user
for help instead of silently using mocks.

## Frontend UI Governance

Before changing frontend UI components, check whether Material UI (MUI)
components can accelerate the work. New or materially changed form surfaces
must use MUI components for controls, menus, loading, empty, disabled,
validation, and error states. Transfer, reorder, or compare interactions must
use accessible MUI-compatible patterns before custom controls are introduced.

## Module README Discipline

Every direct module under `apps/` and `packages/` must maintain a local
`README.md` that lists current code files, implemented business logic,
dependencies, and consumers. After editing code under a module, verify that
module's README is current and update it in the same change when inventory,
behavior, dependencies, or consumers changed.

## Service Startup Requirements

This project owns its local runtime dependencies. Before starting API, worker,
or web services, start this repository's Docker Compose services from the
`person-agent/` root:

```bash
docker compose up -d postgres redis
```

Verify `docker compose ps` shows `person-agent-postgres-1` on host port `5433`
and `person-agent-redis-1` on host port `6380`. Do not treat external Docker
Compose projects as this project's Postgres or Redis, and do not point this
project at `localhost:5432` or `localhost:6379` unless the user explicitly asks
to share external infrastructure.

Expected local service ports:

- API: `http://127.0.0.1:8787`
- Web: `http://127.0.0.1:3100` when port `3000` is already occupied
- Postgres: `postgres://persona_agent:persona_agent@localhost:5433/persona_agent`
- Redis: `redis://localhost:6380`

When starting services from Codex or another non-interactive runner, use a
persistent process manager such as `screen` for API/Web sessions. Write logs
under `runtime/dev-logs/`, then verify both
`curl http://127.0.0.1:8787/health` and `curl -I http://127.0.0.1:3100` before
reporting that the server is running.

## Spec Kit

<!-- SPECKIT START -->
For additional context about technologies to be used, project structure,
shell commands, and other important information, read the current plan
at specs/009-workbench-data-backed-fields/plan.md
<!-- SPECKIT END -->

## User Preference
Alignment gate:
- After finishing Phase 1, Phase 2, and US1, review the implemented behavior against docs/prd/PRD_v8.md and docs/prd/Appendix_v8.md.
- If behavior, naming, DTO semantics, evidence boundaries, or provider constraints drift from the PRD, fix the implementation before continuing.

No TODO gate:
- No TODO/FIXME/stub/placeholder implementation may remain in apps/* or packages/* source files.
- If something is intentionally deferred, represent it as an explicit P0 boundary response or document it in specs/001-evidence-grounded-persona-memory/quickstart.md, not as TODO in code.

No mock final-chain gate:
- Final runtime UX/API/worker chain must not depend on hardcoded mock data, fake services, or in-memory happy-path shortcuts.
- Tests may mock only true system boundaries: external provider, time/randomness, filesystem when unavoidable.
- Do not mock internal modules, repositories, persona-core policies, API route handlers, or worker jobs.
- If external provider configuration is missing or unhealthy, pause provider-backed implementation and ask for user assistance instead of substituting mock responses.

Validation required before reporting done:
- Run provider availability check if the implemented slice touches provider-backed behavior.
- Run rg scans for TODO/FIXME/stub/placeholder/mock/fake/dummy in implementation files and explain any allowed test-only boundary mocks.
- Run pnpm typecheck, pnpm test, pnpm lint, and git diff --check.
- Update README.md for every changed direct module under apps/* or packages/*.
- Report completed task IDs, failing tests added first, final validations, and remaining unchecked tasks.

## Git commit name policy
- Format: {timestamp}_implementation_{Step}: {summary of current commit}
- Example: 0627_implementation_Step1: v8 runtime baseline and phase-gated implementation prep
