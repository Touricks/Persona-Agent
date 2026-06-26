# Implementation Plan: AI Input Management Package

**Branch**: `002-ai-input-management` | **Date**: 2026-06-20 | **Spec**: `specs/002-ai-input-management/spec.md`

**Input**: Feature specification from `specs/002-ai-input-management/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command. See `.specify/templates/plan-template.md` for the execution workflow.

## Summary

Create a dedicated `packages/ai` workspace package that owns LLM request
templates, typed provider request builders, demo fixture sets, and eval fixtures.
Move current LLM-adjacent hardcoded strings and page-local demo records out of
`packages/persona-core` and `apps/web` while keeping evidence-first rules,
answer-mode policy, memory validation, and contracts in their existing authority
packages. Provider-backed E2E must use the configured `.env.local` interface when
it is healthy; hardcoded mock provider interfaces are not acceptable deliverables.

## Technical Context

**Language/Version**: TypeScript 5.9 on Node.js >=25

**Primary Dependencies**: Existing pnpm workspaces, Zod 4 contracts, Vitest,
Playwright, Next.js 15, Hono 4, MUI 9; no new runtime dependency required for the
planning slice

**Storage**: File-backed package modules and fixture assets under `packages/ai`;
no new database storage

**Testing**: Vitest for request builders, fixture boundaries, and mock/provider
selection guards; Playwright for provider-aware E2E scenarios

**Target Platform**: Local Node/Next/Hono demo and E2E test environment

**Project Type**: TypeScript monorepo web application with shared packages

**Performance Goals**: AI input builders remain deterministic and synchronous;
provider health check should complete within normal E2E setup time and never
silently fall back to mocks

**Constraints**: No hardcoded mock provider interface as delivered behavior;
provider-backed E2E must use `.env.local` interface when healthy; evidence-first
rules and contracts remain outside prompt templates; demo fixtures must be named
and swappable

**Scale/Scope**: One new shared package and migration of current P0 LLM-adjacent
inputs for extraction, transfer answer, correction guidance, memory patch, demo
pages, `/test` pages, and transfer-question eval

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- PASS - Evidence-first behavior: prompt templates and provider request builders
  cannot override evidence/no-answer/memory validation policy, and provider
  output remains schema-validated before use.
- PASS - Speaker-neutral normalization: demo transcript fixtures must preserve
  source speaker labels and cannot pre-bind product roles.
- PASS - Product-level spec and contract-first delivery: request builders consume
  existing `packages/contracts` DTOs and contracts are documented before
  implementation tasks.
- PASS - Material UI form interaction standard: this feature does not introduce
  new frontend forms; demo page fixture consumption keeps existing MUI surfaces.
- PASS - Testable demo quality gates: Vitest, Playwright, provider health checks,
  fixture switching, and no-mock-runtime guards are identified.

## Project Structure

### Documentation (this feature)

```text
specs/002-ai-input-management/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── ai-package-contracts.md
│   ├── provider-e2e-contracts.md
│   └── fixture-contracts.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/
├── ai/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts
│       ├── provider/
│       │   ├── provider.ts
│       │   ├── env.ts
│       │   └── structured-output.ts
│       ├── prompts/
│       │   ├── attitude-card-extraction.ts
│       │   ├── transfer-answer.ts
│       │   ├── correction-guidance.ts
│       │   └── memory-patch.ts
│       ├── demo/
│       │   ├── workspace-demo.ts
│       │   ├── card-demo.ts
│       │   ├── correction-demo.ts
│       │   ├── memory-demo.ts
│       │   └── evidence-gap-demo.ts
│       └── eval/
│           └── transfer-questions.ts
├── persona-core/
│   └── src/
│       ├── cards/
│       ├── answers/
│       ├── corrections/
│       └── memory/
└── contracts/
    └── src/

apps/
├── web/
├── worker/
└── api/

tests/
├── contract/
├── integration/
├── unit/
└── e2e/
```

**Structure Decision**: Add `packages/ai` as a shared package for AI input
composition and demo/eval fixtures. Keep `packages/contracts` as schema authority
and `packages/persona-core` as deterministic policy authority. `apps/*` consume
`packages/ai` but must not define provider prompts, mock provider responses, or
demo fixture records inline.

## Complexity Tracking

No constitution violations or exceptions.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|

## Phase 0 Research Output

Generated `research.md` with decisions for:

- `packages/ai` package boundary and dependency direction.
- Prompt template versus product policy separation.
- Demo/eval fixture ownership.
- Provider-backed E2E `.env.local` health behavior.
- Test-only mock provider boundaries.

No unresolved clarification items remain.

## Phase 1 Design Output

Generated:

- `data-model.md`
- `contracts/ai-package-contracts.md`
- `contracts/provider-e2e-contracts.md`
- `contracts/fixture-contracts.md`
- `quickstart.md`

## Post-Design Constitution Check

- PASS - Evidence-first behavior: contracts require provider request builders to
  consume reviewed records and keep no-answer/evidence validation outside
  provider text.
- PASS - Speaker-neutral normalization: fixture contracts prohibit product-role
  assignment in raw transcript fixtures.
- PASS - Product-level spec and contract-first delivery: all new package,
  provider, fixture, and E2E behavior is documented before tasks.
- PASS - Material UI form interaction standard: no new form surface is planned.
- PASS - Testable demo quality gates: quickstart defines lint/typecheck/test/E2E,
  provider health, fixture-switching, and no-hardcoded-mock checks.
