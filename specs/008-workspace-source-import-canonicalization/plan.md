# Implementation Plan: Workspace, Source Import, and Canonicalization

**Branch**: `008-workspace-source-import-canonicalization` | **Date**: 2026-06-30 | **Spec**: `specs/008-workspace-source-import-canonicalization/spec.md`

**Input**: Feature specification from `specs/008-workspace-source-import-canonicalization/spec.md`

## Summary

Implement the first data-backed source import path. Add pure Feishu/canonical JSONL normalization in `packages/persona-core`, backend-owned import DTO schemas in `packages/contracts`, Postgres repositories in `packages/db`, Fastify workspace/source routes in `apps/api`, artifact storage integration through `ArtifactStore`, integration tests, README updates, validation scans, task summary, and commit.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Existing Fastify, Zod, pg, Drizzle schema, ArtifactStore, persona-core

**Storage**: Postgres for product truth; ArtifactStore for raw upload bytes

**Testing**: Vitest parser tests, API injection + local Postgres + local ArtifactStore integration tests, DB migration checks

**Target Platform**: Product API import path consumed by future web and worker slices

**Project Type**: pnpm workspace app and packages

**Performance Goals**: Reference Feishu transcript parses synchronously in local tests; later worker normalization can reuse the pure normalizer

**Constraints**: No provider calls; no profile-memory writes; no `/test`; no manual DTO builder; parser failure writes no partial source state

**Scale/Scope**: Workspace creation and source import/canonicalization only

## Constitution Check

- Source of truth: Task 8 uses `docs/persona_memory_v10/architecture/05-profile-build-workflow.md`, `02-persistence-postgres.md`, PRD v10 source/import sections, and `docs/reference/input_example/feishu_input.txt`.
- Provider gate: Not applicable because no provider-backed behavior is executed. `.env.local` provider key presence is inspected without printing values.
- Runtime preflight: Postgres, Redis, and MinIO are healthy; `pnpm db:migrate`, `pnpm db:check`, `pnpm object-store:check`, and `pnpm worker:check` pass before implementation.
- Module README discipline: `apps/api`, `packages/contracts`, `packages/db`, and `packages/persona-core` READMEs must be updated with changed files, logic, dependencies, and consumers.
- Source comments: every TypeScript source file added or edited under `apps/` and `packages/` must start with a comment; every function must have a leading comment.
- No mock final-chain gate: tests may use a local ArtifactStore and isolated Postgres schema as true boundaries; no internal API/repository/worker modules are mocked.

## Project Structure

### Documentation (this feature)

```text
specs/008-workspace-source-import-canonicalization/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
packages/contracts/src/source-role.ts
packages/contracts/src/contracts.test.ts
packages/persona-core/src/source-import.ts
packages/persona-core/src/source-import.test.ts
packages/persona-core/src/index.ts
packages/db/src/source-import-repository.ts
packages/db/src/source-import-repository.test.ts
packages/db/src/index.ts
apps/api/src/source-import-service.ts
apps/api/src/routes/workspaces.ts
apps/api/src/api.test.ts
apps/api/src/app.ts
```

**Structure Decision**: Keep parsing pure in `persona-core`, persistence in `packages/db`, artifact+repository orchestration in `apps/api`, and HTTP parsing in route modules.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Synchronous import in API | Task 8 must prove canonical rows and import quality before later worker slices | Queue-only path would not provide immediate acceptance evidence for canonicalization and DB rows |
