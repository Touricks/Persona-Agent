# DB Import Foundation Slice V1

Status: Accepted
Owner: Backend + Data + QA
Last Updated: 2026-06-27
Applies To: First database-backed implementation slice
Depends On: `../../product/product_scope_v1.md`, `../../architecture/domain_v1.md`, `../../contracts/contract_mapping_v1.md`
Blocks: Queue-backed import, evidence windows, provider extraction, persona commit implementation
Decision State: Accepted

## 1. Executive Summary

This is the first implementation slice after `docs/core` creation. It turns
source import from DTO-shaped behavior into Postgres-backed durable behavior.

## 2. Scope

In scope:

- Drizzle/Postgres client, ping, close, transaction helper.
- Initial migration for workspace, source, canonical timeline, import quality, and queue outbox tables.
- Source import repository.
- `POST /api/workspaces/{workspaceId}/sources` writes durable source and outbox/job request.
- Import normalization writes canonical timeline and import quality report.
- README inventories for changed modules.

Out of scope:

- Full provider extraction.
- Persona commit generation.
- Full OpenAPI generation.
- Production auth.

## 3. Public Behavior

The import route accepts Feishu text or JSONL and returns a staged source state.
The source and canonical timeline must be readable from Postgres in tests. If
queue runtime is not yet wired, the route must still write a durable outbox row
or return a typed queue-unavailable result according to runtime mode.

## 4. Tests First

1. DB ping integration test.
2. Migration smoke test.
3. Source import route persists SourceDocument.
4. Import normalization persists CanonicalTimelineMessage rows.
5. Import quality report is read from persistence.
6. Duplicate import has deterministic message ids and idempotent/conflict behavior.

## 5. Definition Of Done

- Durable source import is proven through Postgres.
- No final import UX depends on generated sample state.
- API and DB READMEs are updated.
- `pnpm typecheck` and targeted tests pass.
- `git diff --check` passes.

## 6. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Outbox publisher in same slice | Backend/Worker | Add outbox table now; BullMQ publisher can be next slice if route response is explicit |
