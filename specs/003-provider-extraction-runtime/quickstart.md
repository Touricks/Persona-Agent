# Quickstart: Provider Extraction Runtime

This guide validates the Provider Extraction Runtime slice. It is a planning
artifact, not an implementation script.

## Prerequisites

- Current feature context:
  `specs/003-provider-extraction-runtime/`
- DB Import Foundation complete or explicitly verified.
- BullMQ Queue Runtime complete or explicitly verified.
- Docker / Docker Compose available.
- Local `.env` or `.env.local` with:
  - `DATABASE_URL` pointing to this repository's Postgres on host `5433`;
  - `REDIS_URL` pointing to this repository's Redis on host `6380`;
  - `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` for provider-backed
    work.

## 1. Start Local Runtime Dependencies

```bash
docker compose up -d postgres redis
docker compose ps postgres redis
```

Expected outcome:

- `person-agent-postgres-1` maps host `5433` to container `5432`.
- `person-agent-redis-1` maps host `6380` to container `6379`.

## 2. Implementation Preflight

Before provider-backed code edits:

```bash
git status --short --branch
node -v
pnpm -v
docker compose ps postgres redis
```

Then inspect active environment files without printing secrets:

```bash
ls -la .env .env.local 2>/dev/null
```

Verify:

- `DATABASE_URL` targets this repository's Postgres.
- `REDIS_URL` targets this repository's Redis.
- `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` are present for
  provider-backed implementation.

If the provider is missing, unauthorized, unreachable, or unhealthy, stop
implementation and ask the user for help. Do not substitute sample provider
output or static JSON.

## 3. Provider Health Gate

Run the project provider check:

```bash
pnpm check:provider
```

Required result:

- endpoint/model status is reported;
- API key is redacted;
- provider unavailable or unauthorized state blocks provider-backed edits.

## 4. TDD Order

Write or update failing tests before implementation in this order:

1. Provider health check redaction and endpoint/model status.
2. Provider request builder includes EvidenceWindow, AnalysisLens, target
   person, domain, schema version, policy version, and correlation id.
3. Provider output schema rejection for forbidden fields across all five
   domains.
4. Worker integration path consumes `window-extraction-orchestration` and
   persists ProviderTrace using a boundary double only at the external provider
   seam.
5. Provider unavailable path returns or persists typed provider failure state.
6. Provider contract-invalid output is rejected and creates no
   ObservationRecord or EvidenceRef.
7. Successful ProviderTrace persistence enqueues `observation-validation`.
8. Audit or `/test` route displays provider trace status without secrets.

## 5. Runtime Proof

The implementation is not complete until a test proves:

```text
EvidenceWindow + AnalysisLens ready
-> typed task client or queue_outbox enqueues window-extraction-orchestration
-> BullMQ worker consumes real queued job
-> worker calls configured provider seam
-> worker persists ProviderTrace
-> strict schema parse marks parsed or rejected state
-> parsed trace enqueues observation-validation
```

The test may replace only the external provider seam for deterministic output.
It must keep internal repositories, job handlers, route handlers, and contracts
real.

## 6. Audit Proof

Validate:

- ProviderTrace stores request metadata, model/endpoint reference, retry count,
  parse status, schema version, token usage when available, and redacted error
  details.
- Rejected provider output is visible in audit state.
- No formal evidence rows are created from rejected or raw provider output.
- Audit/readiness output contains no provider key, authorization header, DB URL,
  or Redis URL.

## 7. README Freshness

Any code edit under these modules requires README verification in the same
change:

- `apps/api/README.md`
- `apps/worker/README.md`
- `packages/ai/README.md`
- `packages/contracts/README.md`
- `packages/db/README.md`

Additional READMEs must be updated if implementation expands into other
`apps/*` or `packages/*` modules.

## 8. Completion Gate

Before reporting completion:

```bash
git status --short --branch
git diff --check
pnpm check:provider
pnpm typecheck
pnpm test
pnpm lint
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

Also run targeted provider extraction tests and report:

- provider health result with secrets redacted;
- tests added first;
- provider boundary doubles used and why;
- queue names and payloads added or changed;
- files changed;
- README files updated;
- remaining blockers only if provider, DB, Redis, or queue runtime prevents
  implementation.

## 9. Completion Record - 2026-06-27

Provider health passed with real configuration:

```json
{
  "status": "provider-healthy",
  "endpoint": "https://ark.cn-beijing.volces.com/api/v3",
  "model": "ep-20260514115629-vhldw",
  "apiKey": "[redacted]",
  "responseId": "resp_021782551846899b060a07fba38d5479db0751ac158bec59921b8"
}
```

Tests were added before implementation for provider health redaction, provider
request building, provider trace contracts/audit, provider output forbidden
fields, provider trace persistence/failures/rejections, real BullMQ provider
extraction, provider-to-observation continuation, and ProviderTrace-id based
observation validation.

Boundary doubles used:

- Provider extraction integration tests replace only the external provider seam
  so the worker, BullMQ, Redis, Postgres repositories, job handlers, and contracts
  remain real.
- Provider trace persistence failure is simulated only at the repository save
  boundary to verify no observation-validation job is enqueued when durable trace
  persistence fails.

Queue and payload changes:

- `window-extraction-orchestration` runs as a provider-backed BullMQ worker job.
- `observation-validation` is enqueued only after ProviderTrace persistence and
  now consumes ProviderTrace id to read candidate data from persisted trace state.
- `observation-validation` job ids use `validate-{providerTraceId}` for the
  observed BullMQ-compatible handoff.

README inventories updated:

- `apps/api/README.md`
- `apps/worker/README.md`
- `apps/web/README.md`
- `packages/ai/README.md`
- `packages/contracts/README.md`
- `packages/db/README.md`

Final validation results:

```bash
git diff --check
pnpm check:provider
pnpm typecheck
pnpm test
pnpm lint
pnpm test:e2e
./node_modules/.bin/vitest run tests/unit/queue-job-ids.test.ts tests/unit/window-extraction-provider.test.ts tests/unit/provider-health-timeout.test.ts tests/unit/provider-health-cli.test.ts tests/contract/provider-readiness.contract.test.ts tests/contract/provider-trace.contract.test.ts tests/contract/provider-audit.contract.test.ts tests/contract/provider-output-forbidden-fields.contract.test.ts tests/integration/provider-trace-persistence.test.ts tests/integration/provider-trace-rejection.test.ts tests/integration/provider-trace-failures.test.ts tests/integration/provider-extraction-worker.test.ts tests/integration/provider-extraction-continuation.test.ts tests/integration/provider-extraction-persistence-failure.test.ts tests/integration/provider-output-no-formal-evidence.test.ts tests/integration/provider-output-window-boundary.test.ts tests/integration/observation-validation-provider-trace.test.ts --passWithNoTests
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

All commands passed. The final `rg` scan returned no implementation-file
matches. No provider, DB, Redis, or queue runtime blocker remains for this slice.
