# Implementation Plan: Debug Workspace Directory Configuration

**Branch**: `0628_langchain_migration` | **Date**: 2026-06-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/008-workspace-parent-config/spec.md`

## Summary

Add a local environment setting for the debug workspace directory that contains
`.person/`. The implementation should keep this separate from the existing
`.persona/` model/dialogue trace system: `.person/` stores local project
documents for debugging, while `.persona/` remains local trace output. The plan
introduces a small local workspace filesystem package, reads configuration from
the existing API/worker environment loading pattern, reports the effective
directory in readiness diagnostics, and validates path safety, manifest
compatibility, secret exclusion, and product evidence separation.

## Technical Context

**Language/Version**: TypeScript 5.9, Node.js `>=24.14.0`, ESM workspace packages

**Primary Dependencies**: pnpm 10.14.0, Node `fs/promises`, Node `path`, existing API/worker `.env.local` readers, existing Vitest test harness

**Storage**: Local filesystem under `{effectiveDebugWorkspace}/.person/`; existing Postgres evidence, persona commit, ProviderTrace, and AnswerTrace persistence remain authoritative product state

**Testing**: Vitest unit, contract, and integration tests with temporary directories; existing `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`

**Target Platform**: Local development API/worker runtime on macOS and Linux-compatible Node filesystem APIs

**Project Type**: TypeScript monorepo package addition plus API/worker environment integration

**Performance Goals**:

- Resolving the debug workspace config should be synchronous or near-zero overhead during environment load.
- Preparing `.person/` should perform only bounded filesystem checks and directory creation.
- Disabled or unused project-document writing should not affect provider, queue, DB, or UI paths.

**Constraints**:

- `.person/` is for local project-document debugging only.
- `.person/` MUST remain distinct from `.persona/` local trace artifacts.
- The existing `PERSONA_LOCAL_WORKSPACE_DIR` keeps its `.persona/` trace meaning; the new `.person/` surface uses `PERSONA_PROJECT_WORKSPACE_DIR`.
- `PERSONA_PROJECT_WORKSPACE_DIR` may be absolute, or relative to the repository root when loaded from `.env.local`; the effective path must be normalized before use.
- The default debug workspace directory is `tmp/person-workspace` under the repository root.
- `.person/` files must not contain API keys, authorization headers, provider credentials, or secret environment values.
- `.person/` files must not become formal evidence, observations, commits, ProviderTrace, AnswerTrace, or PersonaDocument persistence.
- No frontend UI is included in this slice.
- No provider-backed behavior is changed in this slice.

**Scale/Scope**:

- Initial scope covers configuration resolution, `.person/` directory preparation, manifest writing/validation, project-document file contract, readiness diagnostics, tests, and README updates.
- Initial project-document write support can be a local filesystem writer used by API/runtime surfaces; it does not need a browser directory picker or a full document management UI.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- Docs/PRD source authority and reference routing: **PASS**. PRD v8 remains product authority; this feature is scoped as local debugging and does not replace product persistence or evidence flows.
- Evidence-first behavior: **PASS**. `.person/` documents are not formal persona evidence unless they pass existing import, validation, and commit workflows.
- Speaker-neutral normalization: **N/A**. This feature does not change ingestion or speaker binding.
- External model availability gate: **N/A**. This feature does not touch provider-backed calls. If implementation later touches provider code incidentally, `pnpm check:provider` becomes required before that work continues.
- Product-level spec and contract-first delivery: **PASS**. File and readiness contracts are defined before implementation.
- MUI-first frontend delivery: **N/A**. No frontend UI changes are planned.
- Module README inventory discipline: **PASS**. Implementation tasks must update README inventories for `packages/local-workspace`, `apps/api`, `apps/worker`, root scripts, and tests if touched.
- Testable demo quality gates: **PASS**. Quickstart covers custom/default config, path validation, `.person/` creation, malformed manifest rejection, readiness diagnostics, and secret scans.

## Project Structure

### Documentation (this feature)

```text
specs/008-workspace-parent-config/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── project-workspace-file-contract.md
│   └── runtime-diagnostics-contract.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/local-workspace/
├── README.md
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts
    ├── config.ts
    ├── paths.ts
    ├── manifest.ts
    ├── project-document.ts
    └── redaction.ts

apps/api/
├── README.md
└── src/
    ├── app.ts
    └── env.ts

apps/worker/
├── README.md
└── src/
    └── env.ts

tests/
├── contract/
│   ├── project-workspace-file-contract.test.ts
│   └── project-workspace-readiness.contract.test.ts
├── integration/
│   └── project-workspace-runtime.integration.test.ts
└── unit/
    ├── project-workspace-config.test.ts
    ├── project-workspace-paths.test.ts
    ├── project-workspace-manifest.test.ts
    └── project-workspace-redaction.test.ts
```

**Structure Decision**: Add `packages/local-workspace` instead of extending
`packages/local-trace`. The existing `packages/local-trace` package owns
`.persona/` model-call and dialogue trace artifacts. The new package owns
`.person/` project-document debugging artifacts, path resolution, manifest
compatibility, document writes, redaction, and readiness profile generation.
API and worker env readers consume the package so both runtimes agree on the
effective debug workspace directory.

## Complexity Tracking

No constitution violations or complexity exceptions are required.

## Phase 0: Research

Research output is in [research.md](./research.md). Decisions resolved:

- Use a new env variable, `PERSONA_PROJECT_WORKSPACE_DIR`, for `.person/`.
- Keep `.person/` separate from existing `.persona/` trace semantics.
- Add `packages/local-workspace` as the filesystem boundary.
- Resolve relative configured paths against the repository root, then normalize.
- Report effective workspace diagnostics through readiness and startup logs.

## Phase 1: Design And Contracts

Design outputs:

- [data-model.md](./data-model.md)
- [contracts/project-workspace-file-contract.md](./contracts/project-workspace-file-contract.md)
- [contracts/runtime-diagnostics-contract.md](./contracts/runtime-diagnostics-contract.md)
- [quickstart.md](./quickstart.md)

## Post-Design Constitution Check

- Docs/PRD source authority and reference routing: **PASS**. Design preserves PRD v8 product persistence and evidence authority.
- Evidence-first behavior: **PASS**. `.person/` files are local debug documents only and cannot become persona claims without existing import/validation/commit workflows.
- Speaker-neutral normalization: **N/A**.
- External model availability gate: **N/A**. No provider-backed runtime changes are planned.
- Product-level spec and contract-first delivery: **PASS**. File and diagnostics contracts exist.
- MUI-first frontend delivery: **N/A**.
- Module README inventory discipline: **PASS**. Future tasks must update README inventories for all touched direct modules.
- Testable demo quality gates: **PASS**. Quickstart identifies focused test commands and full repository validation.
