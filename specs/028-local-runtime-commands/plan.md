# Implementation Plan: Local Runtime Command Suite

## Technical Context

- Runtime: TypeScript, Node 22+, pnpm 9.
- Existing services: Docker Compose Postgres, Redis, MinIO; Fastify API; Next.js Web; BullMQ Worker package.
- New module: `packages/local-dev`.
- Process state: JSON files under `runtime/dev-state/`.
- Logs: text logs under `runtime/dev-logs/`.

## Design

- Add root package scripts for the four role commands plus stop and provider check helpers.
- Add `apps/worker` dev and readiness entrypoints for implemented queues.
- Add a `packages/local-dev` CLI that orchestrates Docker, migration, managed process lifecycle, provider preflight, and reset verification.
- Add tests for command parsing, env copying, redaction, local reset guardrails, reset confirmation, stale process-state handling, and port-conflict classification.
- Update module READMEs and root/local architecture docs.

## Validation

- Unit: `pnpm local-dev:check`, `pnpm worker:check`.
- Full repo: `pnpm typecheck`, `pnpm test`, `pnpm lint`, `git diff --check`.
- Smoke: run at least provider check and non-destructive readiness checks where local ports allow.
