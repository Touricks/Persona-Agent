# Backend V1

Status: Accepted
Owner: Backend + Data
Last Updated: 2026-06-27
Applies To: API, worker, DB, queue, provider integration
Depends On: `domain_v1.md`, `runtime_flow_v1.md`, `../contracts/contract_mapping_v1.md`
Blocks: Backend implementation and database import
Decision State: Accepted

## 1. Executive Summary

Backend V1 is a Hono API plus BullMQ worker runtime backed by Postgres/Drizzle
and Redis. API routes validate commands, write durable state, and enqueue work;
workers perform import normalization, provider orchestration, validation,
aggregation, commit building, and answer/eval jobs.

## 2. Current Reality

The API package has v8 routes and contract-surface behavior. The next backend
step is to add real DB client, migrations, repositories, transaction helper,
queue outbox, and worker wiring.

## 3. Target State

### 3.1 Module Boundaries

| Module | Owns | Must not own |
| --- | --- | --- |
| `apps/api` | HTTP validation, route composition, services, task client | raw provider fallback, long-running extraction |
| `apps/worker` | BullMQ runtime, job registry, provider orchestration, background writes | HTTP response shaping |
| `packages/contracts` | DTO and job payload schemas | DB-specific row shapes |
| `packages/db` | Drizzle schema, client, migrations, repositories, transactions | business policy decisions |
| `packages/persona-core` | deterministic validators, policies, aggregation, commit/answer policy | route-specific serialization |
| `packages/ai` | provider request builders, response parsers, health helpers | final persona truth |

### 3.2 Runtime Dependencies

- Node.js >=25.
- pnpm 10.14.0.
- Hono 4 API.
- Drizzle/Postgres for durable truth.
- Redis/BullMQ for queue runtime.
- Zod 4 for schemas.
- External provider configured by `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, `TEXT_API_KEY`.

## 4. Contracts / Interfaces

Backend implements `../contracts/contract_mapping_v1.md`. Route handlers should
delegate persistence to repositories and queue work to a typed task client.

## 5. Implementation Slices

| Slice | Backend scope | Notes |
| --- | --- | --- |
| DB import foundation | DB client, migrations, source repository, import route | First |
| Queue foundation | Redis connection, queue registry, outbox publisher | Before queue-backed claims |
| Provider extraction | health check, provider trace repository, parse status | Before extraction claims |
| Commit foundation | transaction helper, commit repository, head movement | Before profile UI completion |
| Answer/governance | answer repositories, export, purge | Release hardening |

## 6. Acceptance Tests

- DB ping and migration smoke pass.
- Source import writes durable rows and outbox job.
- Queue worker consumes real Redis job in integration test.
- Provider health check redacts secrets.
- Commit transaction rollback preserves head.
- Workspace purge removes workspace-owned rows.

## 7. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Outbox scheduler placement | Backend/Worker | Worker-owned local scheduler |
| Direct SQL in tests | Backend/Data | Allowed only for setup/assertion, not implementation |

## 8. Related Docs

- `runtime_flow_v1.md`
- `../implementation/slices/db_import_foundation_slice_v1.md`
