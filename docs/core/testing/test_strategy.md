# Test Strategy

Status: Accepted
Owner: QA and engineering
Last Updated: 2026-07-12
Applies To: PersonaMemory quality gates, including workspace model-call Trace
Depends On: ADR-022; `docs/core/techstack/09-testing-quality-gates.md`
Blocks: Done claims for implementation, Trace cutover, and UI migration
Decision State: Accepted

## 1. Release Rule

No feature is done until it passes:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

Provider-backed work also verifies configured provider readiness. UI-facing work
requires browser validation against the intended worktree's running stack.
Trace release additionally requires the ADR-022 capture/projector/MinIO matrix,
clean-cutover evidence, prompt-v1 prerequisite evidence, and a d064-owned
runtime sequence.

## 2. Core layers

| Layer | Owns |
| --- | --- |
| Contracts | Zod parser behavior, DTO gates, queue payload schemas, Trace availability/error envelopes, and workspace display-name limit. |
| DB repositories | Transactions, idempotency, retention, version/head invariants, event/outbox/projection epochs, leases, and ownership query scope. |
| API routes | Typed envelopes, dependency wiring, API liveness/readiness separation, server redaction, and cross-workspace denial. |
| Worker tests | Queue parsing, idempotent delivery, provider failure classification, capture/projector retry, and writer heartbeat semantics. |
| Object-store integration | General `putIfAbsent` hash-collision handling for immutable recovery copies and deterministic generation objects, serialized canonical writes, retention cleanup, and MinIO canary. |
| Web tests | Model-only Trace timeline/detail, no legacy cards/routes, i18n, loading/error/availability states, and keyboard/collapse behavior. |
| Browser smoke | Correct localhost checkout, login, real persisted route/render/network evidence at desktop and mobile. |
| Postman | API workflow smoke and typed no-data/error envelopes; it contains no secrets. |

## 3. Workspace model-call Trace acceptance matrix

| Gate | Required proof |
| --- | --- |
| Dispatch timing | Deterministic clock shows `startedAt` immediately before `fetch` and `completedAt` on successful, HTTP-error, parse-error, timeout/abort, and transport-error paths. |
| Redaction | Capture and response each remove nested secret/header/connection/env/data-URL values while retaining allowed token-usage facts. |
| Attribution | Chat retrieval/final, extraction, merge, and session summarize each emit the correct workspace/origin/attempt; a no-context probe emits none. |
| Complete record | Every retained snapshot event directly embeds the complete redacted effective input/output; 2 MiB failure is explicit, not a clipped payload. |
| Durable capture | Event/outbox/desired epoch commit atomically; same `modelCallId` is idempotent, different-content collision fails visibly, and capture failure never fails a provider response. |
| Immutable objects | General `putIfAbsent` accepts matching checksum retries and rejects divergent collisions without overwrite for both per-call recovery and generation objects. |
| Projector | Same-workspace advisory lock, cross-workspace parallelism, `startedAt,id` ordering, deterministic `epoch-${targetEpoch}` generation key, matching-hash resume, differing-hash terminal collision before canonical put, and crash before/after canonical put preserve a complete snapshot without lost events. |
| Capacity/retention | 48/64 MiB warning/failure does not publish a partial snapshot; 14-day expiry publishes range/count/reason before body deletion and cleanup failure stays visible. |
| Availability | Healthy capture reaches canonical snapshot within the ADR envelope; stale, capacity, payload, retention, and failed states are typed and never fabricate detail. |
| Auth/cutover | Workspace owner sees authorized sensitive content; foreign/unauthenticated callers do not. No new Trace reader uses legacy rows/artifacts, and old nested routes are gone only after domain-read replacements pass. |
| Prompt v1 | Before S5, reviewer-accepted real-provider completion reports exist for 098 and 099. Inventory/parity then proves every current effective surface is byte-equivalent v1 with `baseline` and no version-string behavior branch. |
| Health | `/health` has no dependency write; `/ready` requires fresh canary and capture/projector writer heartbeats when enabled. The canary proves unique-key put/get/body+SHA/delete/absence. Provider check remains independent. |

## 4. Existing product regression gates

- Persona Chat still calls tools and preserves the reply-status-before-final
  invariant; DeepAgent state is not long-term product truth.
- Profile Build preserves source/binding/verification/merge/version/head
  invariants and no-delta behavior.
- Queue/outbox remains durable across Redis outage; worker duplicate delivery
  does not duplicate product effects.
- Profile Preview does not expose raw source text; chat import remains explicit.
- Trace remains GET-only and has no manual DTO builder or `/test` route.

## 5. Required runtime and browser sequence for S6

1. Prove listeners for API, worker, and web belong to the d064 worktree.
2. Verify `GET /api/system/ready`.
3. Verify capture/projector writer readiness.
4. Run the unique-key MinIO put/get/hash/delete/absence canary.
5. Run `pnpm local:provider:check`.
6. After the S5 gate, produce one Chat and one non-Chat v1/baseline event and
   inspect complete redacted snapshot/detail evidence.
7. Browser-check the canonical Trace routes at 1440x900 and 390x844, including
   loading, empty, succeeded, failed, capacity, retention, and unavailable
   states without page horizontal overflow.

## 6. Drift scans

Run targeted scans for `TODO|FIXME|stub|placeholder|mock|fake|dummy`, `/test`,
manual DTO builders, direct BullMQ construction outside runtime, raw-source or
secret leaks, forbidden PersonaDocument writes from chat paths, old Trace
routes/readers, legacy trace-table access by the new API, and prompt-version
runtime branching.
