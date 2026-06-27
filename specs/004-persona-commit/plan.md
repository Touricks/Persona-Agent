# Implementation Plan: Persona Commit Runtime

**Branch**: `004-persona-commit` | **Date**: 2026-06-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/004-persona-commit/spec.md`

## Summary

Implement the Persona commit/read-model runtime slice after evidence validation
and aggregation inputs are complete or explicitly verified. The slice replaces
route-local DTO synthesis with Postgres-backed commit finalization: deterministic
commit/hash policy, immutable PersonaRepositoryCommit and PersonaSnapshot rows,
commit-pinned PersonaDocument rows, atomic PersonaHead movement, restore as a
new linear commit, and audit/read behavior that stays stable after newer commits.

This plan does not generate OpenAPI, does not implement provider-backed answer
generation, and does not implement aggregation itself. It consumes verified
aggregation snapshot inputs and makes commit/read-model persistence real.

## Technical Context

**Language/Version**: TypeScript 5.9. Current executable manifest declares
Node.js `>=24.14.0`; docs/core still records Node.js `>=25`. Commit runtime
implementation should avoid Node 25-only APIs unless runtime target is amended.

**Primary Dependencies**: Hono 4, Zod 4, Drizzle/Postgres, `pg`, Vitest,
existing `@persona-agent/contracts`, `@persona-agent/persona-core`, and
`@persona-agent/db`.

**Storage**: PostgreSQL is the durable source of truth for
`persona_repository_commits`, `persona_snapshots`, `persona_heads`,
`persona_documents`, and commit audit/read-model support. Redis/BullMQ is not
required unless implementation also publishes post-commit jobs.

**Testing**: Vitest unit, contract, route, and Postgres integration tests.
Integration tests must use real Postgres or an explicitly isolated equivalent,
not process memory.

**Target Platform**: Local monorepo runtime with API on `127.0.0.1:8787` and
Postgres on host `5433`.

**Project Type**: Full-stack TypeScript web application plus shared packages
and worker runtime.

**Performance Goals**: Correctness, reproducibility, and auditability first.
Commit finalization is expected to be bounded by one workspace transaction.
Historical document reads should be simple indexed lookups by
`workspaceId + personaCommitId + personId`.

**Constraints**:

- Use TDD; failing tests first.
- No full OpenAPI in this slice.
- No in-memory final commit repository, hardcoded PersonaDocument, fake
  snapshot, sample persona, or route-local synthesized commit state.
- Commit, snapshots, PersonaDocuments, and PersonaHead update are one Postgres
  transaction.
- Historical commit/read rows are immutable.
- Restore creates a new commit and preserves history.
- PersonaDocument and Answer read by explicit commit id or active head resolved
  through Postgres.
- No TODO/FIXME/stub/placeholder/mock/fake/dummy tokens in implementation
  files.

**Scale/Scope**: Complete Persona commit/read-model runtime for P0 linear
history. Branch, rebase, selective replay, semantic diff, and copy-on-write
optimization remain P1+.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- PASS - Docs/PRD source authority and reference routing: this plan depends on
  `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, `docs/core/*`, and
  `docs/self-use/stage2_docs/persistence_design_v1.md`.
- PASS - Evidence-first behavior: commits consume validated/aggregated evidence
  inputs and do not allow CandidateObservation or provider raw output to become
  final persona memory.
- PASS - Speaker-neutral normalization: this slice does not bind speakers; it
  requires upstream evidence/aggregation inputs to be complete or verified.
- N/A - External model availability gate: this slice is not provider-backed.
  If implementation touches provider-backed answer code, `pnpm check:provider`
  becomes mandatory before those edits.
- PASS - Contract-first delivery: behavior contracts, repository contracts, and
  commit read-model contracts are planned before implementation.
- N/A - MUI-first frontend delivery: no frontend UI change is required for this
  planning slice. If version-history UI is changed later, MUI governance
  applies.
- PASS - Module README inventory discipline: affected `apps/api`,
  `apps/worker` if jobs are touched, `packages/contracts`, `packages/db`, and
  `packages/persona-core` READMEs must be updated during implementation.
- PASS - Testable demo quality gates: migration, atomicity, monotonic number,
  reproducible hash, historical reads, restore, no-change, and API persistence
  tests are specified.

## Project Structure

### Documentation (this feature)

```text
specs/004-persona-commit/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── commit-runtime-contracts.md
    ├── persona-repository-contracts.md
    └── read-model-contracts.md
```

### Source Code (repository root)

```text
apps/
├── api/
│   ├── src/routes/persona.ts
│   ├── src/routes/persona-answers.ts
│   └── README.md
└── worker/
    ├── src/jobs/persona-snapshot-build.ts
    ├── src/jobs/persona-document-build.ts
    └── README.md

packages/
├── contracts/
│   ├── src/v8/persona.ts
│   ├── src/v8/persona-api.ts
│   ├── src/v8/jobs.ts
│   └── README.md
├── db/
│   ├── src/migrations.ts
│   ├── src/schema/persona.ts
│   ├── src/repositories/persona-repository.ts
│   └── README.md
└── persona-core/
    ├── src/versioning/commit-manifest.ts
    ├── src/versioning/commit-service.ts
    ├── src/versioning/restore-service.ts
    ├── src/snapshot/persona-document.ts
    └── README.md

tests/
├── contract/
├── integration/
└── unit/
```

**Structure Decision**: Deterministic commit and document assembly policies stay
in `packages/persona-core`. Runtime schemas stay in `packages/contracts`.
Drizzle schema, migrations, transaction helper usage, and PersonaRepository
implementations stay in `packages/db`. API routes delegate commit/document/
restore behavior to repositories and do not synthesize final state locally.

## Phase 0: Research Decisions

Phase 0 output is [research.md](./research.md). It resolves:

- Postgres transaction boundary as the source of commit completion.
- Persona-core pure builders as deterministic policy, not final persistence.
- Commit number allocation and concurrent workspace finalization.
- Commit hash reproducibility and volatile timestamp exclusion.
- Restore as new linear commit.
- PersonaDocument and Answer commit pinning through Postgres.
- No-change commit audit behavior.

## Phase 1: Design And Contracts

Phase 1 outputs:

- [data-model.md](./data-model.md)
- [contracts/commit-runtime-contracts.md](./contracts/commit-runtime-contracts.md)
- [contracts/persona-repository-contracts.md](./contracts/persona-repository-contracts.md)
- [contracts/read-model-contracts.md](./contracts/read-model-contracts.md)
- [quickstart.md](./quickstart.md)

## Persona Commit Implementation Slices

| Slice | Scope | Primary Tests | Notes |
| --- | --- | --- | --- |
| PC0 | DB preflight and migration smoke | Commit/read-model tables exist | Blocks DB-backed edits if Postgres unavailable |
| PC1 | Commit contracts and hash policy | Commit hash reproducibility | Exclude volatile timestamps from hash |
| PC2 | PersonaRepository transaction | Atomicity leaves head unchanged on failure | `saveCommitAtomic` owns head movement |
| PC3 | Commit number/head concurrency | Monotonic commit number | Use durable head/commit state and uniqueness |
| PC4 | PersonaDocument persistence | Historical read reproducibility | Read by explicit commit id or active head |
| PC5 | API commit/document routes | Route tests prove persistence | No route-local DTO synthesis |
| PC6 | Restore commit runtime | Restore creates new commit | Preserve target/current history |
| PC7 | No-change and audit | No-change commit visible | Expose manifests, refs, summary |
| PC8 | Validation gate | typecheck/test/lint/scans, README updates | Completion report after gates |

## Runtime Flow For This Slice

```text
validated observations + aggregation snapshot inputs ready
-> commit service builds deterministic commit/snapshot/document candidates
-> PersonaRepository.saveCommitAtomic starts Postgres transaction
-> insert immutable commit row
-> insert immutable snapshot rows
-> insert immutable PersonaDocument rows
-> update persona_heads active pointer
-> transaction commits
-> API/readers resolve explicit commit id or active head from Postgres
```

Restore uses the same transaction boundary:

```text
target historical commit + snapshots loaded from Postgres
-> restore policy builds new restore commit candidate
-> saveCommitAtomic writes new commit/snapshots/documents/head
-> historical rows remain unchanged
```

## Complexity Tracking

No constitution violations are required.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | N/A | N/A |

## Post-Design Constitution Check

- PASS - Design artifacts keep docs/core and PRD as source authority.
- PASS - Commit/read-model output is persisted through Postgres, not DTO-only
  routes.
- PASS - Atomic head movement and historical immutability are explicit
  contracts.
- PASS - TDD and Postgres integration tests are required before implementation
  completion.
- PASS - README freshness and forbidden-token validation are explicit
  completion gates.
