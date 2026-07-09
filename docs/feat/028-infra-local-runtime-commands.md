---
type: feat
scope: infra
layers: [infra]
status: completed
date: 2026-06-30
---

# Task 28: Local Runtime Command Suite

Scope: Four local runtime command wrappers for developer startup, tester workspace bootstrap, app-process restart, destructive integration reset, managed stop, and provider preflight.

## Summary

- Added `packages/local-dev` as the repo-owned command layer for local Docker, DB migration, app process management, provider checks, and reset verification.
- Added root scripts: `local:dev:start`, `local:test-user:start`, `local:test:restart`, `local:integration:reset-start`, `local:services:stop`, `local:provider:check`, and `local-dev:check`.
- Added Worker local `dev` and `ready` entrypoints for implemented `profile-build` and `chat-transcript-import` queues plus periodic outbox publication.
- Added architecture/spec/task docs for local runtime commands.

## Commands Added

| Command | Behavior |
|---|---|
| `pnpm local:dev:start` | Starts Docker dependencies, initializes MinIO, migrates DB, starts API/Web/Worker. |
| `pnpm local:test-user:start` | Starts the stack, creates one test workspace, writes `runtime/dev-state/test-user.json`, and prints the workspace URL. |
| `pnpm local:test:restart` | Restarts only repo-managed API/Web/Worker without clearing data. |
| `pnpm local:integration:reset-start -- --yes` | Requires confirmation, validates local-only URLs, clears Docker volumes, restarts stack, verifies empty data. |
| `pnpm local:services:stop` | Stops only repo-managed process groups recorded in runtime state. |
| `pnpm local:provider:check` | Sends a real Responses API request and prints redacted health fields. |

## Files Changed

- Root: `.gitignore`, `package.json`, `pnpm-lock.yaml`, `README.md`.
- Worker: `apps/worker/src/dev-worker.ts`, `apps/worker/src/env.ts`, `apps/worker/src/readiness-cli.ts`, `apps/worker/package.json`, `apps/worker/README.md`.
- Local command package: `packages/local-dev/**`.
- Docs/specs: `docs/persona_memory_v10/architecture/12-local-runtime-commands.md`, `specs/028-local-runtime-commands/**`, API/Web README updates.

## Validation

| Check | Result |
|---|---|
| Provider gate | pass: `pnpm local:provider:check` returned HTTP 200, status `completed`, response id present. |
| Worker readiness | pass: `pnpm --filter @persona-memory/worker ready -- --json` returned Redis `PONG` and zero queue depths. |
| Local-dev unit tests | pass: `pnpm local-dev:check`, 6 tests. |
| Worker targeted tests | pass: `pnpm --filter @persona-memory/worker worker:check`, 9 tests. |
| Typecheck | pass: `pnpm typecheck`. |
| Full tests | pass: `pnpm test`, 23 files and 132 tests. |
| Lint | pass: `pnpm lint`. |
| Stub/mock scan | pass for implementation files; no matches outside tests. |
| Path-scoped whitespace | pass for this task's touched files. |
| Global whitespace | blocked by pre-existing `AGENTS.md:30` trailing whitespace outside this task's edits. |

## Smoke Result

- `pnpm local:dev:start` successfully started Docker dependencies, initialized MinIO, ran DB migrations, and started the API.
- The command then correctly refused to continue because `127.0.0.1:3000` was occupied by an unmanaged existing Next.js process.
- `pnpm local:services:stop` stopped the API process started by the smoke test and left runtime service state empty.

## Remaining Risks

- Full happy-path `local:dev:start` / `local:test-user:start` smoke still requires freeing the existing unmanaged `3000` listener or adopting it into managed runtime state in a future explicit migration.
- Destructive `local:integration:reset-start -- --yes` was not run to avoid clearing current local Postgres/Redis/MinIO data during this implementation pass.
