# Implementation Plan: Fastify Product API Foundation

**Branch**: `006-fastify-api-foundation` | **Date**: 2026-06-30 | **Spec**: `specs/006-fastify-api-foundation/spec.md`

**Input**: Feature specification from `specs/006-fastify-api-foundation/spec.md`

## Summary

Implement `apps/api` as the Fastify Product API foundation. Add app factory, system routes, Zod route helper, typed/redacted error handling, OpenAPI export, server entrypoint, tests, package scripts/dependencies, and README updates.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Fastify, Zod

**Storage**: None in this slice; future routes use repositories and worker task client

**Testing**: Vitest Fastify injection tests

**Target Platform**: Node.js API process consumed by future web and worker orchestration slices

**Project Type**: pnpm workspace app

**Performance Goals**: App factory should be lightweight and injection-testable

**Constraints**: Product API owns route parsing/response mapping; no `/test` route; no manual DTO builder; no long-running workflow ownership

**Scale/Scope**: System health/readiness and OpenAPI export only

## Constitution Check

- Source of truth: Task 6 uses `docs/persona_memory_v10/architecture/00-system-overview.md` and `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`.
- Provider gate: Not applicable because no provider-backed behavior is executed.
- Auth gate: `AUTH_SECRET` is missing locally; auth/session middleware is not implemented in this foundation slice.
- Module README discipline: `apps/api/README.md` must be updated with changed files, logic, dependencies, and consumers.
- Source comments: every TypeScript source file added under `apps/api` must start with a comment; any function must have a leading comment.
- No mock final-chain gate: tests use Fastify injection against the real app factory, not fake route handlers outside the app.

## Project Structure

### Documentation (this feature)

```text
specs/006-fastify-api-foundation/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
apps/api/
├── README.md
├── package.json
└── src/
    ├── api.test.ts
    ├── app.ts
    ├── errors.ts
    ├── index.ts
    ├── openapi.ts
    ├── routes/
    │   └── system.ts
    ├── server.ts
    └── zod-route.ts
```

**Structure Decision**: Keep API foundation code in `apps/api`; later product routes can add modules under `src/routes/` and reuse the Zod route helper/error envelope.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| N/A | N/A | N/A |
