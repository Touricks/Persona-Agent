# Implementation Plan: Contracts and DTOs

**Branch**: `002-contracts-dto` | **Date**: 2026-06-30 | **Spec**: `specs/002-contracts-dto/spec.md`

**Input**: Feature specification from `specs/002-contracts-dto/spec.md`

## Summary

Implement the PersonaMemory v10 contracts package as the shared TypeScript/Zod parser authority for current DTOs. Add schema modules, exported inferred types, LLM-facing gate metadata, backend field ownership metadata, focused Vitest coverage, and module README updates.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Zod for runtime parsing; Vitest for tests; existing TypeScript and ESLint foundation

**Storage**: N/A for this slice

**Testing**: Vitest unit tests plus root `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`

**Target Platform**: Shared TypeScript package consumed by future API, worker, web, DeepAgent runtime, provider surface, and DB packages

**Project Type**: pnpm workspace package

**Performance Goals**: Contract parsing stays synchronous and local; no network or database calls

**Constraints**: LLM-facing DTOs have <= 3 model-authored string concepts and <= 8 top-level fields; backend ids/status/lifecycle/evidence refs/profile read models are not model-authored; no parallel parser library

**Scale/Scope**: Current PersonaMemory v10 DTO set from `architecture/01-contracts-dto.md`

## Constitution Check

- Source of truth: Task 2 uses `docs/persona_memory_v10/product/PRD_v10.md` and `docs/persona_memory_v10/architecture/01-contracts-dto.md`.
- Provider gate: Not applicable because this slice does not call providers; Task 0 provider health already passed.
- Module README discipline: `packages/contracts/README.md` must be updated with changed files, business logic, dependencies, and consumers.
- Source comments: every TypeScript source file added under `packages/contracts` must start with a comment; any function must have a leading comment.
- No mock final-chain gate: tests may use local sample DTO values only; no fake runtime services are introduced.

## Project Structure

### Documentation (this feature)

```text
specs/002-contracts-dto/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
packages/contracts/
├── README.md
├── package.json
└── src/
    ├── chat.ts
    ├── core.ts
    ├── gate-metadata.ts
    ├── index.ts
    ├── persona-document.ts
    ├── profile-build.ts
    ├── source-role.ts
    ├── version.ts
    └── contracts.test.ts
```

**Structure Decision**: Keep DTO families split by contract boundary and re-export from `packages/contracts/src/index.ts`. Keep metadata and tests in the contracts package because these gates belong to parser authority.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| N/A | N/A | N/A |

