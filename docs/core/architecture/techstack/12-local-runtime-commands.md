# 12. Local Runtime Command Suite

Status: current (audited 2026-07-06) — implemented command surface for local development, test bootstrap, restart, destructive integration reset, and provider preflight.

## 1. Purpose

The repository owns a local runtime command layer so testers and developers do not need to compose Docker, API, Web, Worker, migration, MinIO, and provider checks by hand.

## 2. Command Surface

| Command | Audience | Data effect |
|---|---|---|
| `pnpm local:test-user:start` | New tester | Creates one test workspace through Product API after starting dependencies and app services. |
| `pnpm local:dev:start` | Developer | Starts dependencies and app services without creating product data. |
| `pnpm local:test:restart` | Tester | Restarts repo-managed API/Web/Worker processes without clearing data. |
| `pnpm local:integration:reset-start -- --yes` | Integration tester | Clears local Docker volumes for Postgres, Redis, and MinIO, then restarts the stack. |
| `pnpm local:services:stop` | Operator | Stops only repo-managed app processes from runtime state. |
| `pnpm local:provider:check` | Operator | Performs a real provider request and reports redacted health status. |

## 3. Runtime Ownership

- Docker Compose owns local Postgres, Redis, MinIO, and MinIO bucket initialization.
- `packages/local-dev` owns command orchestration, process state, local-only reset guardrails, redacted provider checks, and smoke verification.
- `apps/api` remains the Product API process on `127.0.0.1:8787`.
- `apps/web` remains the Next.js process on `127.0.0.1:3000`.
- `apps/worker` owns BullMQ worker startup and readiness for implemented worker handlers only.

## 4. Safety Rules

- `.env.local` may be created once from `.env.example`; existing `.env.local` is never overwritten.
- Runtime logs and process state live under `runtime/dev-logs/` and `runtime/dev-state/`; neither is committed.
- Managed process stop uses the saved PID and verifies the saved cwd before terminating a process group.
- A busy API or Web port without matching managed process state is a blocker; commands do not silently switch ports.
- Destructive reset requires `--yes` and refuses non-local `DATABASE_URL`, `REDIS_URL`, or `S3_ENDPOINT`.
- Provider preflight never prints API keys or secret-bearing URLs.

## 5. Integration Reset Verification

After destructive reset, the command must verify:

- API `/api/system/health` returns HTTP 200.
- Web `/` returns HTTP 200.
- `GET /api/workspaces` returns an empty workspace list.
- BullMQ queue readiness reports zero waiting, active, delayed, failed, and completed jobs.
- MinIO bucket exists and contains no objects.
