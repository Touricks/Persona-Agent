# Decisions

Status: Accepted
Owner: Project team
Last Updated: 2026-06-27
Applies To: Architecture decisions for Persona Agent v8
Depends On: `../README.md`
Blocks: Drift-prone implementation decisions
Decision State: Accepted

## 1. Current Decisions

| Decision | State | Evidence |
| --- | --- | --- |
| PRD source of truth is `docs/prd/PRD_v8.md` | Accepted | `docs/README.md` |
| OpenAPI is deferred until behavior contract mapping is accepted | Accepted | `../contracts/contract_mapping_v1.md` |
| P0 durable truth is Postgres | Accepted | `../architecture/domain_v1.md` |
| Queue runtime is Redis/BullMQ plus outbox for durable triggers | Accepted | `../architecture/runtime_flow_v1.md` |
| Frontend framework is Next.js App Router + React 19 + MUI 9 | Accepted | `../architecture/frontend_v1.md` |

## 2. ADR Policy

Create ADRs when a decision changes durable storage shape, API compatibility,
security exposure, provider policy, or frontend framework boundaries.
