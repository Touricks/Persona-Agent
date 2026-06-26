# Research: AI Input Management Package

## Decision: Add `packages/ai` As The AI Input Boundary

**Rationale**: Prompt templates, provider request builders, demo fixtures, and
eval fixtures are AI-input concerns, but they are not product contracts or core
evidence policy. A dedicated package lets tests and demos switch inputs without
editing runtime code.

**Alternatives considered**: Keeping these values in `packages/persona-core` was
rejected because it mixes provider/demo inputs with deterministic evidence-first
rules. Keeping demo fixtures in `apps/web` was rejected because UI pages should
compose views, not own scenario data.

## Decision: Keep Contracts And Evidence Policy Outside Prompt Templates

**Rationale**: Provider prompts should express tasks and desired output shape,
but Zod schemas and evidence/no-answer rules must remain authoritative outside
LLM text. This prevents provider output from overriding disabled cards,
orientation assumptions, memory validation, or no-answer policy.

**Alternatives considered**: Letting prompts encode all rules was rejected
because prompt-only governance is hard to test and easy to regress.

## Decision: Use Named Demo Fixture Sets

**Rationale**: Demo owners need predictable scenario switching. Named fixtures
for workspace flow, cards, corrections, memory, evidence gaps, and transfer
questions make browser tests deterministic while keeping page code clean.

**Alternatives considered**: JSON-only fixtures were considered, but TypeScript
fixture modules better reuse branded contract types and can export small builder
helpers. Raw JSON can still be used when product owners need non-code editing.

## Decision: Provider-backed E2E Uses `.env.local` When Healthy

**Rationale**: The user explicitly requires E2E tests to use the provided
interface when `.env.local` is normal. A health/config check makes this
observable and prevents hidden mock fallback.

**Alternatives considered**: Always using mocks in E2E was rejected because it
would violate the requirement and hide provider integration failures. Always
requiring provider access was rejected because local unit/integration tests must
remain deterministic and runnable without credentials.

## Decision: Mock Providers Are Test-only

**Rationale**: Mock providers are useful for unit and integration tests, but a
mock provider must never be reachable from production/demo runtime selection.
Naming and import boundaries should make accidental use obvious.

**Alternatives considered**: A runtime `MOCK_PROVIDER=true` switch was rejected
because it can accidentally become the delivered demo path.
