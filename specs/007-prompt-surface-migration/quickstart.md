# Quickstart: Prompt Surface Migration Governance

## Prerequisites

- Work from the `0628_langchain_migration` branch.
- Review `docs/prd/PRD_v8.md` and `docs/prd/Appendix_v8.md`.
- Review `docs/reference/README.md` and provider request examples under
  `docs/reference/responseAPI_example/`.
- Before implementation changes provider-backed runtime behavior, verify
  provider availability:

```bash
pnpm check:provider
```

## Scenario 1: Validate Migration Decision Coverage

Goal: every active provider prompt surface has one migration disposition.

Suggested checks:

```bash
rg -n "window_extraction\\.|persona_grounded_answer" packages/provider-surface/src specs/007-prompt-surface-migration
pnpm vitest run tests/contract/provider-surface-registry.contract.test.ts
pnpm vitest run tests/contract/prompt-migration-decision-coverage.contract.test.ts tests/unit/prompt-migration-surface-inventory.test.ts tests/unit/prompt-migration-decision-validation.test.ts
```

Expected outcome:

- Six active provider surfaces are covered.
- Each surface can be mapped to a migration decision record or generated task.
- No surface depends on mutable external prompt aliases for production behavior.

## Scenario 1A: Validate US1 Migration Boundary Decisions

Goal: prove the MVP migration boundary is complete before experiment or
promotion work is considered production-ready.

Suggested checks:

```bash
pnpm vitest run tests/contract/prompt-migration-decision-coverage.contract.test.ts tests/unit/prompt-migration-surface-inventory.test.ts tests/unit/prompt-migration-decision-validation.test.ts tests/unit/prompt-migration-alias-boundary.test.ts
```

Expected outcome:

- The active registry surfaces and decision records have the same six ids.
- Reject, promote-candidate, and mutable-alias decision rules are enforced.
- Production runtime eligibility still requires local artifacts and replay
  evidence.

## Scenario 2: Validate Promotion Record Completeness

Goal: a production-eligible candidate has enough evidence to be reviewed and
rolled back.

Suggested checks:

```bash
rg -n "promotionId|rollbackReference|qualityEvidenceRefs|runtimeParserRef" specs/007-prompt-surface-migration
pnpm vitest run tests/contract/prompt-promotion-record.contract.test.ts tests/contract/prompt-traceability-manifest.contract.test.ts tests/integration/prompt-promotion-traceability.test.ts
```

Expected outcome:

- Promotion records include exact local artifact references.
- Immutable external references are optional but never replace local replay
  evidence.
- Rollback references are mandatory.

## Scenario 3: Validate Provider Boundary Preservation

Goal: prompt migration does not weaken PRD v8 provider output boundaries.

Suggested checks:

```bash
pnpm vitest run tests/contract/provider-output-forbidden-fields.contract.test.ts
pnpm vitest run tests/integration/provider-output-window-boundary.test.ts
pnpm vitest run tests/integration/provider-output-no-formal-evidence.test.ts
pnpm vitest run tests/integration/persona-answer-reproducibility.test.ts
```

Expected outcome:

- Forbidden fields remain rejected.
- Window-outside evidence remains rejected.
- Provider output cannot become formal evidence without validation.
- Persona answers remain commit-pinned and reproducible.

## Scenario 4: Validate Full Repository Readiness

Run the standard validation set before reporting implementation complete:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

Expected outcome:

- Type checking, tests, lint, and whitespace checks pass.
- Any README updates required by changed direct modules under `apps/` or
  `packages/` are included in the same change.

## Notes

- This quickstart validates governance artifacts and future implementation
  boundaries. It does not require starting API, worker, or web services unless a
  later task changes runtime behavior.
- If a later implementation adds UI for prompt review, apply the MUI-first
  frontend requirements from the constitution and update the affected module
  README files.
