# Quickstart: Workbench Data-Backed Fields

## Preconditions

1. Work from `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`.
2. Before implementation that calls provider-backed extraction or answer generation, inspect `.env` / `.env.local` and run:

```bash
pnpm check:provider
```

3. Start repository-owned dependencies before API/web validation:

```bash
docker compose up -d postgres redis
docker compose ps
```

Expected ports:

- Postgres: `5433`
- Redis: `6380`
- API: `http://127.0.0.1:8787`
- Web: `http://127.0.0.1:3100` when `3000` is occupied

## Implementation Verification

Run standard validations:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

Run field-governance scans after implementation:

```bash
rg -n "Source hash|Evidence ref|Source message|Identity statement|Persona commit id|Answer mode" 'apps/web/app/persona'
rg -n "buildCommitBuildRequest|buildEvidenceTrace|buildTimelineMessages|buildCandidateObservation|snapshotSeeds|pipelineManifest" 'apps/web/app/persona'
```

Expected result: formal persona routes do not contain manual DTO builders or formal inputs for those fields. Matches under `apps/web/app/test` are allowed only when clearly scoped to Test Audit.

## Manual Browser Scenario

1. Start API and web with repository-owned Postgres/Redis.
2. Open the formal persona profile route for a person.
3. Confirm profile source, binding, evidence, provider, observation, commit, and document state are shown as module-backed selectors, read-only status, or blockers.
4. Confirm the profile route does not ask for source hash, evidence ref, quote, source message id, snapshot seed, or pipeline manifest.
5. Open the formal persona answer route.
6. Confirm the only editable business free-text input is the question.
7. Confirm commit selection uses active head or Version History options, not a raw text field.
8. Submit a question and confirm the returned answer mode is displayed as result state.
9. Open `/test/evidence` and confirm any manual DTO fields are clearly inside Test Audit.

## API Contract Scenario

Read workbench readiness:

```bash
curl -s http://127.0.0.1:8787/api/workspaces/ws_001/workbench/personas/person_001/readiness
```

Expected response shape:

- `editableFields` is exactly `["question"]` for formal answer.
- Missing module state appears in `blockers`.
- Commit choices appear in `versions`.
- Formal answer defaults point to active head or a selectable version.

Attempt a rejected formal commit run with DTO fragments:

```bash
curl -s -X POST http://127.0.0.1:8787/api/workspaces/ws_001/workbench/personas/person_001/commit-runs \
  -H 'content-type: application/json' \
  -d '{"snapshotSeeds":[],"pipelineManifest":{},"quote":"manual"}'
```

Expected result: validation rejects manual DTO fields.

## Required README Updates During Implementation

Update these READMEs if their modules change:

- `apps/api/README.md`
- `apps/web/README.md`
- `packages/contracts/README.md`
- `packages/db/README.md`
- `packages/persona-core/README.md`

## Test Coverage Targets

- Contract tests for `WorkbenchReadiness`, `WorkbenchFieldBinding`, rejected formal commit-run fields, and answer request subset.
- Integration tests for missing import, incomplete binding, missing evidence, missing PersonaDocument, and successful data-backed readiness.
- Browser tests proving only question is editable on formal answer workbench and manual DTO fields are isolated to `/test`.
