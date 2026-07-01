# Backend Architecture

Status: Accepted synthesis
Owner: Backend maintainers
Last Updated: 2026-07-01
Applies To: Fastify API, repositories, workers, queues, storage, traces
Depends On: `docs/persona_memory_v10/architecture/02-persistence-postgres.md`, `03-redis-worker-runtime.md`, `11-technical-stack-and-preflight.md`
Blocks: Backend changes and UI route assumptions
Decision State: Accepted

## 1. Executive Summary

The backend is split into Product API, worker runtime, contracts, and durable
repositories. Fastify parses commands and queries. Workers execute long-running
jobs. Repositories own transactions and durable truth.

## 2. Current Reality

Processes:

```text
apps/web      Next.js / React / MUI
apps/api      Fastify Product API
apps/worker   BullMQ workers and outbox publisher
postgres      durable truth
redis         queue runtime
minio/local   artifact store
```

Important packages:

- `packages/contracts`: Zod API/queue/provider/tool schemas.
- `packages/db`: repositories and Drizzle schema.
- `packages/persona-core`: deterministic policy and formatting.
- `packages/provider-surface`: prompt/schema registry.
- `packages/deepagent-runtime`: orchestration and tools.

## 3. Target State

Backend changes must keep these ownership lines:

- API services call repositories, not raw SQL business logic.
- Worker handlers parse queue payloads and call services/repositories.
- Queue outbox is durable in Postgres; Redis is delivery runtime.
- Object storage stores artifacts; DB metadata remains authoritative.
- Provider outputs are parsed, verified, and never direct product truth.

## 4. Contracts / Interfaces

Readiness:

- `/api/system/health`
- `/api/system/ready`
- `/openapi.json`

Critical dependency readiness includes workspace, source import, role binding,
profile build, profile preview, persona chat, chat transcript import, and Trace
Console services.

## 5. Implementation Slices

- Repository transaction tests before service wiring.
- API route tests for dependency-present and dependency-missing paths.
- Worker idempotency tests for duplicate delivery.
- Postman collections for API-backed workflow changes.

## 6. Acceptance Tests

Required commands:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

Provider-backed work also requires provider readiness before implementation.

## 7. Open Decisions

- Static OpenAPI artifact generation can be added later; the current API exports
  `/openapi.json` at runtime.
- Auth/session boundaries are not yet a P0 focus in local workbench flow.

## 8. Related Docs

- `docs/persona_memory_v10/architecture/02-persistence-postgres.md`
- `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`
- `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`
