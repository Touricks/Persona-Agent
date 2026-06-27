# Quickstart: Provider Surface Registry

## Objective

Validate that provider prompts and provider-facing JSON schemas are centralized
in `packages/provider-surface`, runtime request builders consume the registry, and
`packages/contracts` remains the runtime parser authority.

## Prerequisites

Start from repo root:

```bash
docker compose up -d postgres redis
pnpm install
```

Provider-backed implementation must run:

```bash
pnpm check:provider
```

If provider health fails, pause provider-backed implementation and request user
assistance instead of continuing with sample output.

## Expected Implementation Shape

After implementation, these files should exist:

```text
packages/provider-surface/package.json
packages/provider-surface/README.md
packages/provider-surface/tsconfig.json
packages/provider-surface/src/index.ts
packages/provider-surface/src/types.ts
packages/provider-surface/src/registry.ts
packages/provider-surface/src/prompts/index.ts
packages/provider-surface/src/prompts/compiler.ts
packages/provider-surface/src/prompts/window-extraction-core.ts
packages/provider-surface/src/prompts/window-extraction-dialogue.ts
packages/provider-surface/src/prompts/window-extraction-decision.ts
packages/provider-surface/src/prompts/window-extraction-relationship.ts
packages/provider-surface/src/prompts/window-extraction-topic.ts
packages/provider-surface/src/prompts/persona-grounded-answer.ts
packages/provider-surface/src/schemas/index.ts
packages/provider-surface/src/schemas/core-window-output.ts
packages/provider-surface/src/schemas/dialogue-window-output.ts
packages/provider-surface/src/schemas/decision-window-output.ts
packages/provider-surface/src/schemas/relationship-window-output.ts
packages/provider-surface/src/schemas/topic-window-output.ts
packages/provider-surface/src/schemas/persona-answer-output.ts
```

These existing files should consume the registry:

```text
packages/ai/src/v8/window-extraction.ts
packages/ai/src/v8/persona-answer.ts
```

Runtime provider output parsers should live in `packages/contracts`. If
`personaAnswerProviderOutputSchema` is currently package-local to
`packages/ai`, move it to contracts before wiring the registry consumer.

## Validation Scenarios

### Scenario 1: Registry coverage

Run targeted registry contract tests:

```bash
./node_modules/.bin/vitest run tests/contract/provider-surface-registry.contract.test.ts --passWithNoTests
```

Expected:

- All six provider call ids are present.
- Each entry has prompt template id, schema id, schema name, schema version,
  policy version, consumer, and runtime parser reference.
- Root and nested provider JSON schemas use `additionalProperties: false`.
- Prompt templates expose maintainer metadata, five model-facing sections,
  synthetic examples, JSON schema instructions, field semantics, and critical
  rules.
- Compiled prompt instructions exclude maintainer metadata.

### Scenario 2: Request builders consume registry

Run existing provider request builder tests plus any new registry assertions:

```bash
./node_modules/.bin/vitest run tests/unit/window-extraction-provider.test.ts tests/unit/persona-answer-provider.test.ts --passWithNoTests
```

Expected:

- Window extraction request builders use registry prompt/schema values for all
  five domains.
- Persona grounded answer request builder uses registry prompt/schema values.
- Request body remains compatible with Responses API JSON-schema format.

### Scenario 3: Runtime parser authority remains in contracts

Run provider forbidden-field contract tests:

```bash
./node_modules/.bin/vitest run tests/contract/provider-output-forbidden-fields.contract.test.ts tests/contract/provider-output.contract.test.ts --passWithNoTests
```

Expected:

- Forbidden provider fields are still rejected by runtime schemas.
- Unknown provider fields remain rejected.
- CandidateObservation remains limited to `claim`, `evidence`,
  `counterEvidence`, and `scopeHints`.
- Persona grounded answer output parsing is exported from
  `@persona-agent/contracts`.

### Scenario 4: Full quality gate

Run:

```bash
pnpm typecheck
pnpm lint
pnpm test
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

Expected:

- All commands pass.
- Forbidden-token scan has no implementation-file matches. An exit code of `1`
  from `rg` means no matches.

## Completion Report Requirements

Implementation completion should report:

- Provider health result, redacted.
- Registry entries added.
- Prompt templates and JSON schemas moved or created.
- Request builders changed.
- Tests added first.
- README files updated.
- Validation commands and results.
