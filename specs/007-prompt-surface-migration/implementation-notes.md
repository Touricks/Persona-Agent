# Implementation Notes: Prompt Surface Migration Governance

## Source Review

Reviewed before implementation:

- `docs/prd/PRD_v8.md`
- `docs/prd/Appendix_v8.md`
- `docs/reference/README.md`
- `docs/reference/responseAPI_example/POST.md`
- `specs/007-prompt-surface-migration/spec.md`
- `specs/007-prompt-surface-migration/plan.md`
- `specs/007-prompt-surface-migration/research.md`
- `specs/007-prompt-surface-migration/data-model.md`
- `specs/007-prompt-surface-migration/contracts/`
- `specs/007-prompt-surface-migration/quickstart.md`

## Provider Availability

`pnpm check:provider` was run before provider-adjacent implementation work.

Redacted result:

- `.env`: missing
- `.env.local`: present
- `TEXT_BASE_URL`: set
- `TEXT_ENDPOINT_ID`: set
- `TEXT_API_KEY`: set
- provider status: `provider-healthy`
- endpoint: `https://ark.cn-beijing.volces.com/api/v3`
- model: `ep-20260514115629-vhldw`
- API key: redacted by checker output

## Project Setup Verification

- Git repo detected.
- `.gitignore` already covers Node/TypeScript, logs, environment files, local runtime state, and editor files.
- `.dockerignore` already covers Docker critical patterns.
- `eslint.config.mjs` contains ignore entries for generated/build/coverage files.
- `.prettierignore` already covers generated package and build artifacts.
- No publish-facing `.npmignore` is required because the root package is private.

## Validation Log

Validation commands and story checkpoint results are recorded as the tasks are completed.

### US1 Migration Boundary Decisions

Command:

```bash
pnpm vitest run tests/contract/prompt-migration-decision-coverage.contract.test.ts tests/unit/prompt-migration-surface-inventory.test.ts tests/unit/prompt-migration-decision-validation.test.ts tests/unit/prompt-migration-alias-boundary.test.ts --passWithNoTests
```

Recorded result:

- PASS in targeted run.
- Decision coverage includes six active provider surfaces.
- Mutable external aliases are rejected for production eligibility.
- Reject and promote-candidate decision rules are covered.

### US2 External Experiment Boundary

Command:

```bash
pnpm vitest run tests/unit/prompt-migration-fixture-boundary.test.ts tests/unit/prompt-migration-candidate-validation.test.ts tests/integration/prompt-migration-no-production-drift.test.ts --passWithNoTests
```

Recorded result:

- PASS in targeted run.
- External experiments are limited to synthetic or redacted fixture classes.
- Candidate validation rejects mutable external aliases.
- Candidate experiment records do not mutate production provider-surface registry entries.

### US3 Promotion And Traceability Boundary

Command:

```bash
pnpm vitest run tests/contract/prompt-promotion-record.contract.test.ts tests/contract/prompt-traceability-manifest.contract.test.ts tests/integration/prompt-promotion-traceability.test.ts --passWithNoTests
```

Recorded result:

- PASS in targeted run.
- Promotion records require immutable external references, quality evidence, and rollback metadata.
- Traceability manifests require replay fields and local artifact references.
- Provider trace builder carries optional prompt promotion metadata while preserving credential redaction.

### Package-Level Type Checks

Commands:

```bash
pnpm --filter @persona-agent/provider-surface typecheck
pnpm --filter @persona-agent/ai typecheck
pnpm --filter @persona-agent/contracts typecheck
```

Recorded result:

- PASS.

### Quickstart Scenario Validation

Commands:

```bash
rg -n "window_extraction\\.|persona_grounded_answer" packages/provider-surface/src specs/007-prompt-surface-migration
rg -n "promotionId|rollbackReference|qualityEvidenceRefs|runtimeParserRef" specs/007-prompt-surface-migration
pnpm vitest run tests/contract/provider-surface-registry.contract.test.ts tests/contract/prompt-migration-decision-coverage.contract.test.ts tests/unit/prompt-migration-surface-inventory.test.ts tests/unit/prompt-migration-decision-validation.test.ts tests/unit/prompt-migration-alias-boundary.test.ts --passWithNoTests
pnpm vitest run tests/contract/prompt-promotion-record.contract.test.ts tests/contract/prompt-traceability-manifest.contract.test.ts tests/integration/prompt-promotion-traceability.test.ts --passWithNoTests
pnpm vitest run tests/contract/provider-output-forbidden-fields.contract.test.ts tests/integration/provider-output-window-boundary.test.ts tests/integration/provider-output-no-formal-evidence.test.ts tests/integration/persona-answer-reproducibility.test.ts --passWithNoTests
pnpm vitest run tests/unit/prompt-migration-fixture-boundary.test.ts tests/unit/prompt-migration-candidate-validation.test.ts tests/integration/prompt-migration-no-production-drift.test.ts --passWithNoTests
```

Recorded result:

- PASS.
- Registry, decision, promotion, traceability, provider-boundary, fixture, and candidate drift checks all passed.

### Full Repository Validation

Before full test execution, repository-owned local services were confirmed:

- `person-agent-postgres-1`: running on host port `5433`
- `person-agent-redis-1`: running on host port `6380`

Commands:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

Recorded result:

- `pnpm typecheck`: PASS.
- `pnpm test`: PASS, 106 files passed, 185 tests passed, 1 skipped.
- `pnpm lint`: PASS.
- `git diff --check`: PASS.

### PRD v8 Alignment Review

- Active product authority remains `docs/prd/PRD_v8.md` and `docs/prd/Appendix_v8.md`.
- The implementation inventories exactly the six active provider-facing prompt surfaces.
- Provider output boundaries remain unchanged: prompt governance does not turn provider output into formal evidence, observations, snapshots, or commits.
- LangChain/LangSmith-style tooling is represented only as external prompt experimentation and promotion metadata; no LangChain runtime, autonomous tool-calling, multi-agent coordination, or human-pause workflow behavior was introduced.
- Prompt candidates require local artifact, schema, policy, parser, evaluation, reviewer, and rollback references before production eligibility.
- Optional provider trace prompt-promotion metadata is secret-free and remains compatible with existing trace redaction.

### Forbidden Wording Scan

Command:

```bash
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages --glob '*.ts' --glob '*.tsx'
```

Recorded result:

- PASS, no matches in `apps/*` or `packages/*` TS/TSX source files.
