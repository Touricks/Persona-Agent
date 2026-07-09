# Implementation Plan: Role Registry and Per-Source Speaker Binding

**Branch**: `009-role-registry-speaker-binding` | **Date**: 2026-06-30 | **Spec**: `specs/009-role-registry-speaker-binding/spec.md`

**Input**: Feature specification from `specs/009-role-registry-speaker-binding/spec.md`

## Summary

Implement the role registry and source-speaker binding path on top of Task 8 source rows. Add backend-owned role and binding request/response DTO schemas, a pg-backed `RoleRepository`, Fastify role/binding service and routes, integration tests, README updates, validation scans, task summary, and commit.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Existing Fastify, Zod, pg, contract schemas, Task 8 source import repository/service

**Storage**: Postgres is product truth for `workspace_roles` and `speaker_role_bindings`

**Testing**: Vitest contract tests, repository tests with isolated Postgres schema, API injection tests

**Target Platform**: Product API role registry and binding routes consumed by future web/profile build slices

**Project Type**: pnpm workspace app and packages

**Performance Goals**: Binding transactions run locally with existing source imports and no provider calls

**Constraints**: No provider calls; no profile-memory writes; no PersonaVersionCommit; no role class model-authorship; no `/test`; no manual DTO builder

**Scale/Scope**: Role registry CRUD subset and source speaker binding only

## Constitution Check

- Source of truth: Task 9 uses `PRD_v10.md` role sections, `01-contracts-dto.md`, `02-persistence-postgres.md`, and the Task 8 source import path.
- Provider gate: Not applicable because no provider-backed behavior is executed. `.env.local` provider key presence was inspected during current goal preflight without printing values.
- Runtime preflight: Postgres is healthy and `pnpm db:check` passed after Task 8.
- Module README discipline: `apps/api`, `packages/contracts`, and `packages/db` READMEs must be updated with changed files, logic, dependencies, and consumers.
- Source comments: every TypeScript source file added or edited under `apps/` and `packages/` must start with a comment; every function must have a leading comment.
- No mock final-chain gate: tests use isolated Postgres schemas and Fastify injection; no internal modules are mocked.

## Project Structure

### Documentation

```text
specs/009-role-registry-speaker-binding/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
packages/contracts/src/source-role.ts
packages/contracts/src/contracts.test.ts
packages/contracts/src/gate-metadata.ts
packages/db/src/role-repository.ts
packages/db/src/role-repository.test.ts
packages/db/src/index.ts
packages/db/package.json
apps/api/src/role-binding-service.ts
apps/api/src/routes/roles.ts
apps/api/src/app.ts
apps/api/src/index.ts
apps/api/src/api.test.ts
```

**Structure Decision**: Keep role/binding persistence in `packages/db`, API orchestration in `apps/api`, and route input/output authority in `packages/contracts`.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Binding transaction may create role and binding together | `create_new` must not leave a role without a confirmed binding or a binding without the role | Separate API calls would make partial user-confirmed state possible |
