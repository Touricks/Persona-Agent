# Runtime Flow V1

Status: Accepted
Owner: Backend + Worker + Frontend
Last Updated: 2026-06-27
Applies To: End-to-end runtime flow and state transitions
Depends On: `domain_v1.md`, `../contracts/contract_mapping_v1.md`
Blocks: API, frontend, backend, worker, and test implementation
Decision State: Accepted

## 1. Executive Summary

The runtime flow is web action to API validation, Postgres transaction,
BullMQ/outbox continuation, worker/provider processing, validated persistence,
atomic commit, and browser-visible read/audit state. Runtime success is not
defined by returning DTO-shaped objects from stateless handlers.

## 2. Current Reality

Existing API routes and web pages expose v8 workflows, but the next execution
step is database import. The target runtime must replace route-local synthesis
with injected repositories, DB transactions, outbox/queue publishing, and worker
side effects.

## 3. Target State

### 3.1 Happy Path

```text
Web import action
-> API validates source request
-> Postgres creates SourceDocument and queue_outbox row
-> outbox publisher enqueues import-normalization
-> worker writes canonical timeline and import quality
-> user confirms binding and lens
-> API/worker writes EvidenceWindow rows and extraction jobs
-> worker records provider trace
-> worker validates candidates into EvidenceRef and ObservationRecord
-> worker indexes and aggregates evidence
-> commit service creates commit, snapshots, documents, and head atomically
-> Web reads PersonaDocument and evidence trace
-> answer service pins personaCommitId and persists AnswerTrace
```

### 3.2 State Machines

| Object | States | Notes |
| --- | --- | --- |
| SourceDocument | staged, merged, failed, discarded | Row exists before queue work; merged requires commit id |
| Job | waiting, active, completed, failed_retryable, failed_final | Completion means side effects committed |
| ProviderTrace | created, parsed, rejected, failed | Candidate/audit data only |
| Persona commit | building, finalizing, finalized, restore_created | Head moves only in finalize transaction |
| Answer | requested, answered, bounded, no_answer, failed | Always commit-pinned |

### 3.3 Failure Matrix

| Failure | User visible behavior | Recovery |
| --- | --- | --- |
| Postgres unavailable | `/ready` false; mutating routes return dependency error | Start DB and retry |
| Redis unavailable | queue-backed commands fail or outbox remains pending | Restore Redis and replay outbox |
| Provider unavailable | provider-backed jobs stop or retry; no sample output substituted | Fix provider config or retry later |
| Parser failure | source becomes failed with reason | User edits input or retries |
| Quote mismatch | candidate rejected; no EvidenceRef created | Provider/schema/prompt fix |
| Commit transaction failure | head remains unchanged | Retry with same valid input |
| Worker crash | job retries; idempotency prevents duplicates | Restart worker |
| Unsupported P1 request | API returns feature boundary | Wait for P1 design |

## 4. Contracts / Interfaces

| Interface | Runtime fact | Owner |
| --- | --- | --- |
| `/health` | process liveness only | API |
| `/ready` | DB/Redis/provider readiness without secrets | API/Worker |
| `queue_outbox` | durable job publication request | Data/Worker |
| BullMQ queues | background runtime work | Worker |
| provider trace rows | provider request/response audit | AI/Data |
| persona document API | commit-pinned read model | API/Core |
| `/test` audit APIs | parser/provider/validation/commit/answer trace | API/QA |

## 5. Implementation Slices

| Slice | Runtime scope | Notes |
| --- | --- | --- |
| DB import foundation | DB client, migration, source import, timeline write | First slice |
| Queue runtime | Redis connection, queue registry, outbox publisher | Required before worker-backed claim |
| Provider runtime | provider health, trace persistence, parse status | Required before extraction claim |
| Commit runtime | atomic commit/head update | Blocks PersonaDocument correctness |
| UI runtime | MUI browser journey reading API state | No final sample-state chain |

## 6. Acceptance Tests

- Happy path reaches persisted output.
- Failure paths expose recoverable user/API/audit behavior.
- Queue duplicate delivery does not duplicate durable rows.
- Provider-backed behavior checks configured provider availability.
- Commit failure leaves PersonaHead unchanged.

## 7. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Outbox publisher process location | Backend/Worker | Start inside worker runtime for local MVP |
| `/ready` provider strictness | Backend/AI | Strict for provider-backed commands; optional for non-provider routes |

## 8. Related Docs

- `domain_v1.md`
- `backend_v1.md`
- `frontend_v1.md`
- `../testing/test_strategy_v1.md`
