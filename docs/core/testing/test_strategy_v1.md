# Test Strategy

Status: Accepted synthesis
Owner: QA and engineering
Last Updated: 2026-07-01
Applies To: PersonaMemory v10 quality gates
Depends On: `docs/persona_memory_v10/architecture/09-testing-quality-gates.md`
Blocks: Done claims for implementation/UI migration
Decision State: Accepted

## 1. Release Rule

No feature is done until it passes:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

Provider-backed work also requires provider readiness. UI-facing work requires
browser validation.

## 2. Test Layers

| Layer | Owns |
|---|---|
| Contracts | Zod parser behavior, DTO gates, queue payload schemas. |
| DB repositories | Transactions, idempotency, retention, version/head invariants. |
| API routes | Typed envelopes, dependency wiring, route errors. |
| Worker tests | Queue parsing, idempotent delivery, provider failure classification. |
| Web tests | Static render, client/proxy paths, empty/error/success states. |
| Browser smoke | Actual localhost route, click, network, console evidence. |
| Postman | API workflow smoke and expected typed error envelopes. |

## 3. Drift Scans

Run targeted scans for:

- `TODO|FIXME|stub|placeholder|mock|fake|dummy`;
- `/test` and manual DTO builders;
- direct BullMQ construction outside runtime;
- raw source text leaks;
- forbidden PersonaDocument writes from chat paths.

## 4. UI Migration Gates

- No free custom text input except source paste/upload and chat composer unless
  explicitly justified.
- No Trace write actions.
- No other-role profile participant.
- No raw source text in Profile Preview.
- Browser validation after service restart when route code changes.
