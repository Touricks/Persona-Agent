# Implementation Plan: Profile Build Workflow Skeleton

**Branch**: `010-profile-build-workflow-skeleton` | **Date**: 2026-06-30 | **Spec**: `specs/010-profile-build-workflow-skeleton/spec.md`

**Input**: Feature specification from `specs/010-profile-build-workflow-skeleton/spec.md`

## Summary

Implement a provider-free Profile Build skeleton. Add build run/request/step/toolcall DTO schemas, a `ProfileBuildRepository` that validates source/binding/role readiness and writes a queued run plus outbox row transactionally, an API route/service to start builds, a worker handler that idempotently marks runs running and writes workflow skeleton rows, tests, README updates, validation scans, task summary, and commit.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Existing Fastify, Zod, pg, queue contracts, worker runtime/outbox foundation

**Storage**: Postgres for run/step/toolcall/outbox truth; Redis/BullMQ only after outbox replay

**Testing**: Contract tests, repository tests with isolated Postgres schema, API injection tests, worker tests

**Target Platform**: Product API and worker skeleton consumed by later extraction/merge/version tasks

**Project Type**: pnpm workspace app and packages

**Performance Goals**: Local start-build transaction completes synchronously and outbox publication remains replayable

**Constraints**: No provider calls; no profile-memory writes; no PersonaVersionCommit; no PersonaDocument; no PersonaHead move; no direct BullMQ imports outside worker runtime

## Constitution Check

- Source of truth: Task 10 uses `05-profile-build-workflow.md` and `03-redis-worker-runtime.md`.
- Provider gate: Not applicable because no provider-backed behavior is executed.
- Runtime preflight: Redis/BullMQ and Postgres were healthy in current goal preflight and Task 8/9 validation.
- Module README discipline: `apps/api`, `apps/worker`, `packages/contracts`, and `packages/db` READMEs must be updated.
- Source comments: every TypeScript source file added or edited under `apps/` and `packages/` must start with a comment; every function must have a leading comment.
- No mock final-chain gate: tests use isolated Postgres schemas, typed queue payloads, Fastify injection, and real worker repository methods.

## Project Structure

### Documentation

```text
specs/010-profile-build-workflow-skeleton/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
packages/contracts/src/profile-build.ts
packages/contracts/src/contracts.test.ts
packages/contracts/src/gate-metadata.ts
packages/db/src/profile-build-repository.ts
packages/db/src/profile-build-repository.test.ts
packages/db/src/index.ts
packages/db/package.json
apps/api/src/profile-build-service.ts
apps/api/src/routes/profile-builds.ts
apps/api/src/app.ts
apps/api/src/index.ts
apps/api/src/api.test.ts
apps/worker/src/profile-build-handler.ts
apps/worker/src/queue-runtime.test.ts
apps/worker/src/index.ts
```

**Structure Decision**: Keep profile build product truth in `packages/db`, HTTP orchestration in `apps/api`, queue handler skeleton in `apps/worker`, and DTO parser authority in `packages/contracts`.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Start build writes outbox in the same DB transaction | Durable queue intent must survive Redis outage | Direct enqueue from API would lose intent when Redis is unavailable |
