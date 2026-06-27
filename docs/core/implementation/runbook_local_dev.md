# Local Development Runbook

Status: Accepted
Owner: Engineering
Last Updated: 2026-06-27
Applies To: Local v8 development and validation
Depends On: `../architecture/backend_v1.md`, `../testing/test_strategy_v1.md`
Blocks: Reliable local implementation work
Decision State: Accepted

## 1. Executive Summary

Local development must verify dependencies before implementing provider-backed
or database-backed slices. Missing DB, Redis, or provider dependencies should be
reported explicitly, not hidden behind local sample data.

## 2. Commands

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm check:provider
pnpm dev
```

## 3. Runtime Dependencies

- Node.js >=25.
- pnpm 10.14.0.
- PostgreSQL for DB-backed slices.
- Redis for queue-backed slices.
- `.env` or `.env.local` with provider variables for provider-backed slices.

## 4. Preflight

- Run DB ping before DB-backed implementation.
- Run Redis ping before queue-backed implementation.
- Run provider health check before provider-backed implementation.
- Stop and request help if a configured external provider is unavailable.

## 5. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Docker Compose source of truth | Backend | Add or update compose file when DB import slice starts |
