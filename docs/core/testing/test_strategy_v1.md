# Test Strategy

Status: Accepted synthesis
Owner: QA and engineering
Last Updated: 2026-07-02
Applies To: PersonaMemory v10 quality gates
Depends On: `docs/core/architecture/techstack/09-testing-quality-gates.md`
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
| Contracts | Zod parser behavior, DTO gates, queue payload schemas, workspace display-name limit. |
| DB repositories | Transactions, idempotency, retention, version/head invariants, failed-run transition guards. |
| API routes | Typed envelopes, dependency wiring, route errors, display-name validation (16 chars -> 400). |
| Worker tests | Queue parsing, idempotent delivery, provider failure classification, and real-Redis job-exhaustion integration tests: retryable errors exhaust exactly three attempts then fire the exhaustion callback once; final-classified errors fail on the first attempt; `failed_final` outbox flips never override a durable completed reply. |
| Web tests | Static render, client/proxy paths, empty/error/success states, chat reply poll decision helpers (`shouldPollPersonaChatResponse`, `decideChatResponsePollAction`, `derivePendingPoll`), collapse/expand components (`ExpandableListSection`, `DraggableDialog`). |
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
