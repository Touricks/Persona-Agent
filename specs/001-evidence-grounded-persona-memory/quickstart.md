# Quickstart: Evidence-Grounded Persona Memory Roadmap

This guide validates the roadmap package and defines the commands that later
implementation phases must keep passing.

## Prerequisites

- Node.js >=25
- pnpm 10.14.0
- Docker / Docker Compose
- Local `.env.local` for API, database, Redis, and provider settings
- Product sources: `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`
- Reference material: `docs/reference/`

## 1. Install Dependencies

```bash
pnpm install
```

Expected outcome: workspace dependencies install without changing the selected
technology stack.

## 2. Start Local Runtime Dependencies

```bash
docker compose up -d postgres redis
docker compose ps
```

Expected outcome:
- `person-agent-postgres-1` maps host `5433` to container `5432`
- `person-agent-redis-1` maps host `6380` to container `6379`

## 3. Check External Provider Availability Before Implementation

Run this before any provider-backed implementation task:

```bash
set -a
source .env.local
set +a

curl -sS --max-time 30 -o /tmp/persona-provider-check.json -w "%{http_code}\n" \
  "${TEXT_BASE_URL%/}/responses" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TEXT_API_KEY" \
  -d '{
    "model": "'"$TEXT_ENDPOINT_ID"'",
    "store": false,
    "stream": false,
    "input": [
      {
        "role": "user",
        "content": [
          { "type": "input_text", "text": "Reply with OK." }
        ]
      }
    ]
  }'
```

Expected outcome: HTTP `200` and a completed provider response. If the provider
is unavailable, pause implementation and ask the user for configuration help.
Do not fall back to hardcoded mock responses.

## 4. Baseline Static Validation

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

Expected outcome:
- lint passes
- TypeScript project references compile
- contract/unit fixtures pass
- Playwright has passing tests or no-tests pass until UI flows are rebuilt

## 5. Phase Gate Checklist

### Phase 0: Contracts Freeze

```bash
pnpm test -- tests/unit/v8-contracts.test.ts
```

Expected outcome: contract tests reject forbidden provider fields, invalid
numeric claims, invalid identity source shortcuts, and non-ISO cross-process
time fields.

### Phase 1: Import And Canonical Timeline

Validation target:
- Feishu reference input converts to canonical JSONL.
- JSONL lines validate as `CanonicalInputMessage`.
- Repeated import produces stable message ids.
- Import Quality UI can show parser warnings.

### Phase 2: Binding And Lens

Validation target:
- Unconfirmed speakers are blocked.
- unknown and ignore actions are explicit.
- AnalysisLens roles do not alter PersonEntity identity.
- Corrections become canonical conversation messages.

### Phase 3-4: Evidence Windows And Validation

Validation target:
- Same timeline plus policy yields identical windows.
- Provider forbidden fields are rejected.
- Non-evidence numeric claims are rejected.
- Quote mismatch and window-outside references are rejected.
- EvidenceRefs, ObservationRecords, and PersonEvidenceIndex entries are
  reproducible.

### Phase 5-8: Aggregation And Snapshot Commit

Validation target:
- CoreValuePattern activation requires independent evidence groups.
- Domain boundary violations are rejected.
- EvidenceSupportSummary counts are system computed.
- Commit creation and PersonaHead movement are atomic.
- Restore creates a new commit.
- Historical PersonaDocument reads are reproducible.

### Phase 9-10: UI, Audit, Answer

Validation target:
- Persona Profile and Evidence Drawer trace back to original quotes.
- `/test` exposes import, binding, window, provider, validation, aggregation,
  commit, snapshot, and answer traces.
- Every Persona Answer pins `personaCommitId`.
- Insufficient evidence returns bounded or no_answer.
- Lifecycle is never displayed as probability.

## 6. Module README Freshness

For every code edit under a direct module in `apps/` or `packages/`, run:

```bash
find apps packages -mindepth 2 -maxdepth 2 -name README.md | sort
```

Expected outcome: every direct module has a README, and changed modules have
updated file inventory, business logic, dependencies, and consumers.

## 7. Current Planning Artifacts

- [spec.md](./spec.md)
- [plan.md](./plan.md)
- [research.md](./research.md)
- [data-model.md](./data-model.md)
- [contracts/api-contracts.md](./contracts/api-contracts.md)
- [contracts/job-contracts.md](./contracts/job-contracts.md)
- [contracts/provider-contracts.md](./contracts/provider-contracts.md)
- [contracts/ui-contracts.md](./contracts/ui-contracts.md)

## 8. Phase 8 Completion Notes

Date: 2026-06-27

Validated commands:

```bash
pnpm check:provider
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
git diff --check
```

Observed outcome:

- Provider availability returned `provider-healthy`.
- `pnpm lint` passed.
- `pnpm typecheck` passed.
- `pnpm test` passed with 45 files / 69 tests.
- `pnpm test:e2e` passed with 7 Chromium tests.
- `git diff --check` passed.

Source scans:

```bash
rg -n "todo|fixme|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "docs/prd|docs/|specs/001" apps packages -g '*.ts' -g '*.tsx'
rg -n "ideal_role|attitude card|MBTI|OCEAN|Memory Document|Judgment Transfer" . -g '!docs/self-use/**' -g '!node_modules/**' -g '!test-results/**'
rg -n "@persona-agent/(contracts|ai|db|persona-core|ui)/" . -g '*.ts' -g '*.tsx' -g '!node_modules/**' -g '!test-results/**'
```

Observed outcome:

- No TODO/FIXME/stub/placeholder/mock/fake/dummy token remains in TypeScript
  implementation files under `apps/` or `packages/`.
- Direct docs/spec references in TypeScript implementation are absent except
  the Next.js generated `apps/web/next-env.d.ts` documentation comment.
- Legacy product terms only remain in PRD/Appendix non-goal or P1 experimental
  text and earlier phase notes; runtime source files are clean.
- No package subpath imports remain, so package `./*` exports and
  `@persona-agent/*/*` path aliases were removed.

Configuration cleanup:

- Removed the direct unused `nanoid` dependency from the root manifest and
  regenerated `pnpm-lock.yaml`.
- Kept Drizzle/Postgres and Redis/BullMQ stack packages because
  `plan.md`, `spec.md`, and `PRD_v8.md` still define them as the P0 runtime
  stack. Current persistence and queue runtime wiring remains an explicit P0
  boundary, not a code TODO.
- Module inventories were verified for:
  `apps/api`, `apps/web`, `apps/worker`, `packages/ai`, `packages/contracts`,
  `packages/db`, `packages/persona-core`, and `packages/ui`.

Accepted release-hardening boundaries:

- Runtime DB transaction wiring for repository interfaces is not complete in
  this task set. The current implementation provides Drizzle schemas and
  repository boundaries with DTO-driven API behavior.
- BullMQ Redis consumers are not started in the current worker shell. Worker job
  functions are implemented and tested through public job inputs.
- Full five-domain semantic answer retrieval is not complete; Phase 7 implements
  a conservative commit-pinned answer boundary and records the remaining
  retrieval hardening in `phase7-us5-alignment-review.md`.
