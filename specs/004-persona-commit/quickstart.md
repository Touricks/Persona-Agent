# Quickstart: Persona Commit Runtime

This guide validates the Persona Commit Runtime slice. It is a planning
artifact, not an implementation script.

## Prerequisites

- Current feature context: `specs/004-persona-commit/`
- Evidence validation and aggregation inputs complete or explicitly verified.
- Docker / Docker Compose available.
- Local `.env` or `.env.local` with `DATABASE_URL` pointing to this
  repository's Postgres on host `5433`.

## 1. Start Local Runtime Dependencies

```bash
docker compose up -d postgres
docker compose ps postgres
```

Expected outcome:

- `person-agent-postgres-1` maps host `5433` to container `5432`.

Redis is required only if implementation also publishes post-commit jobs.

## 2. Implementation Preflight

Before DB-backed code edits:

```bash
git status --short --branch
node -v
pnpm -v
docker compose ps postgres
```

Then verify:

- `DATABASE_URL` targets this repository's Postgres.
- DB ping succeeds.
- Evidence validation and aggregation inputs are complete or explicitly
  verified for the test fixture.

Do not use process memory as the final commit repository.

## 3. TDD Order

Write or update failing tests before implementation in this order:

1. Migration smoke test for commit/read-model tables.
2. Commit atomicity integration test where injected snapshot/document failure
   leaves PersonaHead unchanged.
3. Commit number monotonicity test within a workspace.
4. Commit hash reproducibility test for the same parent/source/pipeline/
   snapshot input.
5. Historical PersonaDocument read reproducibility test.
6. Restore creates a new commit and does not mutate or delete history.
7. PersonaHead resolves active commit after successful finalize only.
8. No-change commit behavior is explicit and audited.
9. API route tests verify persisted commit/document behavior rather than
   route-local DTO synthesis.

## 4. Runtime Proof

The implementation is not complete until tests prove:

```text
aggregation snapshot inputs ready
-> commit build route/service validates command
-> PersonaRepository.saveCommitAtomic opens Postgres transaction
-> commit row inserted
-> snapshot rows inserted
-> PersonaDocument rows inserted
-> PersonaHead updated
-> transaction commits
-> historical document reads remain stable after later head movement
```

For rollback proof:

```text
existing PersonaHead points to commit A
-> commit B finalization starts
-> injected snapshot or document write failure occurs
-> transaction rolls back
-> PersonaHead still points to commit A
```

## 5. Restore Proof

Validate:

- Restore target commit and snapshots are loaded from Postgres.
- Restore writes a new commit with trigger `restore`.
- Restore writes new snapshots and documents for the restore commit.
- Head moves to restore commit only after transaction success.
- Target and intermediate history remain readable.

## 6. Audit Proof

Validate commit audit includes:

- `parentCommitId`
- `commitHash`
- `commitNumber`
- `sourceManifest`
- `pipelineManifest`
- `snapshotRefs`
- `changeSummary`
- explicit `no_change` trigger when applicable

## 7. README Freshness

Any code edit under these modules requires README verification in the same
change:

- `apps/api/README.md`
- `apps/worker/README.md` if worker jobs are touched
- `packages/contracts/README.md`
- `packages/db/README.md`
- `packages/persona-core/README.md`

Additional READMEs must be updated if implementation expands into other
`apps/*` or `packages/*` modules.

## 8. Completion Gate

Before reporting completion:

```bash
git status --short --branch
git diff --check
pnpm typecheck
pnpm test
pnpm lint
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

Also run targeted persona commit/read-model tests and report:

- docs/core and persistence_design_v1 requirements implemented;
- tests added first;
- transaction/atomicity proof;
- files changed;
- README files updated;
- validation results;
- genuine blockers only.

## 9. Completion Record - 2026-06-27

Preflight:

- `.specify/feature.json`, `AGENTS.md`, and this feature package point to
  `specs/004-persona-commit/`.
- Active `.env.local` provides `DATABASE_URL`, `REDIS_URL`, `TEXT_BASE_URL`,
  `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY`; secret values were not printed.
- `docker compose ps postgres redis` showed this repository's Postgres on host
  `5433` and Redis on host `6380`.
- `docker compose exec -T postgres pg_isready -U persona_agent -d
  persona_agent` passed.
- Provider health was run before editing provider-backed answer route behavior:
  `pnpm check:provider` returned `provider-healthy` with `apiKey:
  "[redacted]"`.

TDD and runtime proof:

- Added failing tests first for migration smoke, commit hash reproducibility,
  atomic save/rollback, monotonic commit numbers, persisted PersonaDocument
  reads, restore persistence and invalid targets, no-change commits, commit
  history audit, route missing-read errors, answer selector behavior, and worker
  persona job boundaries.
- `PostgresPersonaRepository.saveCommitAtomic` now writes
  PersonaRepositoryCommit, PersonaSnapshot, PersonaDocument, and PersonaHead in
  one transaction and reads persisted rows back after commit.
- Persona routes use repository-backed commit finalization, document reads,
  restore, and commit history instead of route-local final DTO synthesis.
- Persona answer API resolves PersonaDocument through PersonaRepository by
  explicit personaCommitId or active head before answer policy/provider logic.
- Persona snapshot worker jobs produce commit-scoped PersonaDocuments for the
  persistence boundary; PersonaDocument worker jobs read persisted documents by
  selector.
- No-change commits keep an explicit affected-person audit record while summary
  change counts remain zero.

Targeted validation:

```bash
./node_modules/.bin/vitest run tests/unit/persona-worker-jobs.test.ts tests/unit/persona-commit-hash.test.ts tests/contract/persona-commit-runtime.contract.test.ts tests/contract/persona-read-model.contract.test.ts tests/contract/persona-api.contract.test.ts tests/contract/persona-audit.contract.test.ts tests/contract/persona-answer.contract.test.ts tests/contract/p0-boundary-response.contract.test.ts tests/integration/persona-commit-migration.test.ts tests/integration/persona-commit-atomicity.test.ts tests/integration/persona-commit-monotonicity.test.ts tests/integration/persona-document-read.test.ts tests/integration/persona-restore.test.ts tests/integration/persona-no-change-commit.test.ts tests/integration/persona-commit-history.test.ts --passWithNoTests
```

Result: passed, 15 files and 24 tests.

Full validation run before completion:

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm test:e2e
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

Final results: typecheck passed; Vitest passed with 88 files and 141 tests;
lint passed; Playwright passed with 7 tests; diff check passed;
forbidden-token scan returned no matches. No DB, Redis, provider, or upstream
aggregation blocker remains for this slice.
