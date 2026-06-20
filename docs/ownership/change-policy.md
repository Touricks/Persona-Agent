# Change Policy

Status: draft
Owner: Project team
Last Updated: 2026-06-20
Applies To: `person-agent`
Depends On: `team-ownership.md`
Blocks: implementation coordination
Decision State: proposed

Use this policy for MVP work across `apps/`, `packages/`, and `docs/`.

## Change Types

| Change Type                       | Default Owner | Required Before Implementation                                       |
| --------------------------------- | ------------- | -------------------------------------------------------------------- |
| UI workflow change                | A             | Check MUI governance and state-machine impact.                       |
| API route or DTO change           | B             | Update `packages/contracts` first.                                   |
| Database schema change            | B             | Update data boundary and migration plan.                             |
| Parser or extraction change       | C             | Update AI boundary and eval fixture expectation.                     |
| Answer-mode change                | C             | Update contracts and state-machine notes.                            |
| Memory Document or indexer change | B/C           | Update persistence, AI boundary, contracts, and `/test` audit rules. |
| Cache or queue change             | B             | Confirm it does not become source of truth.                          |
| Demo fixture or eval change       | C             | Record expected answer behavior.                                     |

## Order Of Work

For cross-boundary features, use this order:

1. Update the relevant doc under `docs/`.
2. Update or add `packages/contracts` schemas.
3. Update `packages/db` or `packages/persona-core` as needed.
4. Update `apps/api` and `apps/worker` orchestration.
5. Update `apps/web` and `packages/ui`.
6. Add the smallest useful tests.

## Contract Rule

If two owners need the same shape, it belongs in `packages/contracts`.

Examples:

- Workflow status enum.
- Answer mode enum.
- Upload/parse error DTO.
- Attitude-card review status.
- Evidence citation view model.
- Feedback event and correction guidance DTOs.
- Memory Document, Memory Entry, Memory Patch, and MemoryIndexer DTOs.

## Cache Rule

Cache may improve performance or queue behavior, but P0 product truth lives in
Postgres. A cached value must be reconstructable from Postgres, source documents,
or deterministic processing of those records.
