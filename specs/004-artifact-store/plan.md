# Implementation Plan: ArtifactStore and MinIO-Compatible Storage

**Branch**: `004-artifact-store` | **Date**: 2026-06-30 | **Spec**: `specs/004-artifact-store/spec.md`

**Input**: Feature specification from `specs/004-artifact-store/spec.md`

## Summary

Implement `packages/object-store` as the artifact byte-storage boundary for PersonaMemory v10. Add the `ArtifactStore` interface, local filesystem adapter, MinIO/S3-compatible adapter, environment config helpers, tests, package dependencies, and README updates while keeping DB metadata ownership outside the package.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: AWS SDK v3 S3 client, Node filesystem APIs, Node crypto APIs

**Storage**: Local filesystem for development and MinIO-compatible S3 for integration tests

**Testing**: Vitest unit/integration tests using temporary directories and repository-owned MinIO

**Target Platform**: Node.js package consumed by future API, worker, source import, and trace code

**Project Type**: pnpm workspace package

**Performance Goals**: Artifact operations are byte-buffer based for P0 tests; streaming can be added when import workflows define large-object limits

**Constraints**: DB metadata remains authoritative; object-store package must not decide source retention, workspace purge, or lifecycle state

**Scale/Scope**: Raw upload artifacts, normalized import artifacts, and large trace/debug payloads when retention policy permits

## Constitution Check

- Source of truth: Task 4 uses `docs/persona_memory_v10/product/PRD_v10.md`, `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`, and persistence retention sections.
- Provider gate: Not applicable because no provider-backed behavior is executed.
- Runtime dependency gate: MinIO must be healthy and bucket setup must pass before S3 integration tests.
- Module README discipline: `packages/object-store/README.md` must be updated with changed files, logic, dependencies, and consumers.
- Source comments: every TypeScript source file added under `packages/object-store` must start with a comment; any function must have a leading comment.
- No mock final-chain gate: tests use temporary filesystem directories and local MinIO, not an in-memory artifact store.

## Project Structure

### Documentation (this feature)

```text
specs/004-artifact-store/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
packages/object-store/
├── README.md
├── package.json
└── src/
    ├── artifact-uri.ts
    ├── config.ts
    ├── errors.ts
    ├── index.ts
    ├── local-artifact-store.ts
    ├── object-store.test.ts
    ├── s3-artifact-store.ts
    └── types.ts
```

**Structure Decision**: Keep adapter implementations, config parsing, URI formatting, typed errors, and tests inside `packages/object-store`; do not introduce repository or DB write logic in this slice.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| N/A | N/A | N/A |
