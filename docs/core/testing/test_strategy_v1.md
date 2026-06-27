# Test Strategy V1

Status: Accepted
Owner: QA + Engineering
Last Updated: 2026-06-27
Applies To: Unit, integration, contract, E2E, provider, and release gates
Depends On: `../architecture/domain_v1.md`, `../architecture/runtime_flow_v1.md`, `../contracts/contract_mapping_v1.md`
Blocks: Implementation gate
Decision State: Accepted

## 1. Executive Summary

Every implementation slice must prove public behavior through tests before it
claims completion. Durable behavior must be tested through Postgres. Queue
behavior must be tested through Redis/BullMQ or the durable outbox publisher.
Provider-backed behavior must check configured provider readiness.

## 2. Test Pyramid

```text
many unit and policy tests
contract/schema tests for DTO and API boundaries
integration tests for DB, queue, provider boundary, API routes
few E2E tests for critical browser journeys
manual provider smoke gates when real external service is required
```

## 3. Ownership Matrix

| Area | Test type | Must cover |
| --- | --- | --- |
| Contracts | unit/contract | forbidden fields, ISO time, DTO parse, job payloads |
| DB import | integration | migration, source write, timeline write, outbox |
| Identity/lens | API integration | binding persistence, unconfirmed block, lens roles |
| Evidence windows | unit/integration | determinism, policy version, unresolved speakers |
| Provider | contract/integration/manual | health, redaction, schema parse, trace persistence |
| Validation | unit/integration | quote mismatch, window outside, dedupe |
| Commit | integration | atomicity, monotonic commit number, historical read |
| Frontend | Playwright | import, binding, evidence drawer, persona, answer |
| Security | integration | no secrets, purge completeness |

## 4. Fixtures

- Feishu transcript-style fixture from `docs/reference/input_example/feishu_input.txt`.
- JSONL canonical input fixture.
- Provider output fixtures with valid output and forbidden fields.
- Quote mismatch and window-outside fixtures.
- Duplicate source span fixture for overlap dedupe.
- Commit atomicity fixture with injected snapshot failure.
- Answer bounded/no-answer fixture.

## 5. Implementation Gates

| Slice | Required tests |
| --- | --- |
| DB import foundation | DB ping, migration smoke, source persistence, timeline persistence, outbox write |
| Queue foundation | enqueue/consume, outbox publish, duplicate idempotency |
| Provider extraction | health check, trace persistence, schema rejection |
| Evidence validation | quote mismatch, window outside, dedupe |
| Commit/read model | atomicity, reproducibility, restore commit |
| Frontend | Playwright journey using API-backed state |
| Governance | export manifest, purge completeness, secret redaction |

## 6. Standard Validation Commands

```bash
git status --short --branch
git diff --cached --check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

Provider-backed slices also run:

```bash
pnpm check:provider
```

## 7. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Test DB provisioning | Backend/QA | Use local Docker Compose or isolated equivalent; do not use process memory for repository integration |
| Full E2E timing | QA/Frontend | Add critical journeys as the corresponding UI surface becomes DB-backed |
