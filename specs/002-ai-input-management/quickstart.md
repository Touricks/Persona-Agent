# Quickstart: AI Input Management Package

## Prerequisites

- Node.js >=25.
- pnpm 10.x.
- Optional `.env.local` with provider endpoint/model/credentials for
  provider-backed E2E.

## Setup

Install dependencies:

```bash
pnpm install
```

## Validation Commands

Run standard gates:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

Run focused AI package validation after implementation:

```bash
pnpm --filter @persona-agent/ai typecheck
pnpm exec vitest run tests/unit/ai-input-management.test.ts
pnpm exec vitest run tests/integration/provider-env.integration.test.ts
```

## Provider-backed E2E Requirement

Before provider-backed E2E, inspect `.env.local` through the provider health
helper.

Supported provider keys:

```bash
TEXT_BASE_URL=https://provider.example/api/v3
TEXT_ENDPOINT_ID=model-or-endpoint-id
TEXT_API_KEY=secret
```

Expected behavior:

- Healthy `.env.local`: E2E uses the configured provider interface and records
  provider trace metadata.
- Unhealthy or missing `.env.local`: provider-backed E2E skips or fails with an
  explicit provider-unavailable reason.
- E2E never silently falls back to a hardcoded mock provider.

## Manual Demo Scenario

1. Open the standard workspace demo.
2. Load a real `.txt` file with `Load .txt file`, or paste real transcript text.
3. Confirm speaker-neutral timeline review preserves source speaker labels.
4. Bind speakers explicitly before asking a transfer question.
5. Ask a question and confirm healthy API runtime `.env.local` produces
   provider-backed answer text; missing provider or unavailable API runtime must
   show `provider-unavailable`.
6. Confirm transcript text and demo source records come from `packages/ai/demo`.
7. Open `/test` card, correction, memory, and evidence-gap surfaces.
8. Confirm each surface imports named fixture sets rather than page-local records.
9. Run transfer-question eval using `packages/ai/eval`.
10. Confirm provider request builders create structured requests for extraction,
   answer expression, correction guidance, and memory patch.

Full user-facing manual: `docs/user-manual-real-files.md`.

## Expected Outcomes

- `packages/ai` is the single home for LLM request templates and demo/eval
  fixture assets.
- `packages/persona-core` retains deterministic evidence-first policies.
- `apps/web` pages do not define scenario records inline.
- `apps/worker` jobs do not define provider prompt strings inline.
- Hardcoded mock provider interfaces are limited to explicit tests.
