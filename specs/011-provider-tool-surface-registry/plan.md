# Implementation Plan: Provider and Tool Surface Registry

**Branch**: `011-provider-tool-surface-registry` | **Date**: 2026-06-30 | **Spec**: `specs/011-provider-tool-surface-registry/spec.md`

**Input**: Feature specification from `specs/011-provider-tool-surface-registry/spec.md`

## Summary

Implement the repository-controlled provider/tool surface registry in `packages/provider-surface`. Add static prompt templates, JSON schema metadata, tool surface entries, DeepAgent config metadata, access-check helpers, provider-surface tests, package/root check scripts, README updates, validation scans, task summary, and commit.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Existing contracts package parser refs, Vitest, TypeScript

**Storage**: None; registry is repository-controlled metadata and not product truth

**Testing**: Provider-surface package tests plus root validation gates

**Target Platform**: Worker extraction workflow and future DeepAgent chat runtime

**Project Type**: pnpm workspace package

**Performance Goals**: Static registry lookups are in-memory and deterministic

**Constraints**: No provider request implementation; no secrets; no DB writes; no BullMQ publication; no mutable external prompt tags; ordinary Persona Chat cannot call workflow write tools

## Constitution Check

- Source of truth: Task 11 uses `08-prompt-tool-surface-registry.md`, `04-deepagent-toolcall-runtime.md`, PRD provider/tool sections, and `docs/reference/responseAPI_example/POST.md`.
- Provider gate: Required variables are present and `/responses` endpoint returned `status=completed` with text output; no secret values were printed.
- Module README discipline: `packages/provider-surface/README.md` must be updated.
- Source comments: every TypeScript source file added or edited under `packages/` must start with a comment; every function must have a leading comment.
- No mock final-chain gate: tests validate static registry metadata without mocking internal modules or runtime code.

## Project Structure

### Documentation

```text
specs/011-provider-tool-surface-registry/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
packages/provider-surface/src/index.ts
packages/provider-surface/src/provider-surface.test.ts
packages/provider-surface/package.json
packages/provider-surface/README.md
package.json
```

**Structure Decision**: Keep provider prompt/schema/tool/DeepAgent metadata in `packages/provider-surface`, with parser references pointing at `packages/contracts`. No API, DB, worker, or provider transport code is introduced in this slice.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| None | Not applicable | Static package registry is the simplest boundary for Task 11 |
