# Contract Mapping V1

Status: Accepted
Owner: API + Frontend + QA
Last Updated: 2026-06-27
Applies To: Behavior-level API, runtime schemas, persistence, frontend viewmodels, and tests
Depends On: `../product/product_scope_v1.md`, `../architecture/domain_v1.md`, `../architecture/runtime_flow_v1.md`
Blocks: OpenAPI generation and contract-changing implementation
Decision State: Accepted

## 1. Executive Summary

This is the current API contract source of truth. It locks behavior-level API
shape before OpenAPI generation. OpenAPI must later be generated from this
mapping and accepted before external API compatibility is promised.

## 2. Contract Layers

| Layer | File/module | Owner | Purpose |
| --- | --- | --- | --- |
| Product | `../product/product_scope_v1.md` | Product | user value and non-goals |
| Behavior API | this document | API + Frontend + QA | route groups, request/response behavior, persistence side effects |
| Runtime schema | `packages/contracts` | Contracts | cross-process validation |
| Persistence | `packages/db` schema/repositories | Backend/Data | durable source of truth |
| Queue payload | `packages/contracts` jobs | Worker/API | async command boundary |
| Frontend viewmodel | `apps/web`, `packages/ui` | Frontend | browser projection |
| Test contract | `tests`, route tests, Playwright | QA/Engineering | regression evidence |
| OpenAPI | `contracts/openapi.yaml` | API + Frontend | deferred generated public contract |

## 3. Direction Of Dependency

```text
PRD
-> docs/core product/domain/runtime
-> behavior-level API contract
-> runtime schemas and persistence schema
-> API validation/serialization
-> frontend adapters/viewmodels
-> contract, integration, and E2E tests
-> OpenAPI after behavior contract acceptance
```

## 4. Behavior-Level API Contract

All mutating responses use the shared API envelope and include typed error
codes on failure. Routes must not expose raw SQL errors, provider secrets, or
database column internals.

| Route | Request behavior | Success behavior | Persistence / queue | Frontend consumer | Required tests |
| --- | --- | --- | --- | --- | --- |
| `GET /health` | no input | liveness status | none | local diagnostics | liveness test |
| `GET /ready` | no input | redacted DB/Redis/provider readiness | dependency pings | local diagnostics | dependency redaction test |
| `GET /api/v1/routes` | no input | mounted route registry and persisted/stateless classification | none | `/test` | registry test |
| `GET /api/workspaces/{workspaceId}/audit` | workspace id | audit metadata and guardrails | reads runtime/audit state | `/test` | audit visibility test |
| `POST /api/workspaces/{workspaceId}/sources` | Feishu text or JSONL source payload | staged source id, import quality pending/ready summary | writes SourceDocument and outbox/job; worker writes timeline and quality | import page | source persistence and stable id tests |
| `POST /api/workspaces/{workspaceId}/people` | display name, aliases, person type | PersonEntity | writes people | binding page | person persistence test |
| `POST /api/workspaces/{workspaceId}/speaker-bindings` | source speaker, action, optional person | SpeakerPersonBinding | writes binding | binding page | unconfirmed speaker block test |
| `POST /api/workspaces/{workspaceId}/analysis-lenses` | purpose, perspective, targets, context, excluded | AnalysisLens | writes lens | binding/lens page | lens role separation test |
| `POST /api/workspaces/{workspaceId}/corrections` | correction text and target context | CanonicalInputMessage/source command | writes canonical correction source/message | correction panel | correction-as-conversation test |
| `POST /api/workspaces/{workspaceId}/evidence-windows/build` | source, lens, timeline refs, policy version | EvidenceWindow set and queue status | writes windows, enqueues extraction | evidence audit | deterministic window test |
| `POST /api/workspaces/{workspaceId}/window-extractions` | window/domain/provider output or extraction command | provider parse/audit status | writes provider trace; enqueues validation | evidence audit | provider schema rejection test |
| `POST /api/workspaces/{workspaceId}/provider-traces` | provider trace command | redacted provider trace | writes provider trace | `/test` | redaction and trace test |
| `POST /api/workspaces/{workspaceId}/observations/validate` | candidate observation and window context | accepted evidence/observation or rejection | writes EvidenceRef, ObservationRecord, index, or rejection | evidence audit | quote/window/dedupe tests |
| `POST /api/workspaces/{workspaceId}/persona-commits/build` | aggregation/snapshot input | commit, snapshots, head, document refs | atomic commit transaction | persona page | head atomicity test |
| `POST /api/workspaces/{workspaceId}/persona-documents/build` | person id and commit id/head selector | PersonaDocument | reads commit-pinned document rows | persona page, answer page | historical read test |
| `POST /api/workspaces/{workspaceId}/persona-commits/restore` | target commit id | new restore commit | atomic restore commit transaction | version history | restore linearity test |
| `POST /api/workspaces/{workspaceId}/persona-answers` | question and personaCommitId | PersonaAnswer and AnswerTrace | writes answer and trace; provider trace if used | answer page | answer commit coverage test |

## 5. Runtime Schema Mapping

| DTO family | Runtime schema owner | Persistence owner | Frontend viewmodel |
| --- | --- | --- | --- |
| SourceDocument, CanonicalInputMessage, CanonicalTimelineMessage | `packages/contracts` | `packages/db` import repositories | import quality view |
| PersonEntity, SpeakerPersonBinding, AnalysisLens | `packages/contracts` | identity repositories | binding/lens forms |
| EvidenceWindow, CandidateObservation, provider outputs | contracts + AI schemas | evidence repositories and provider traces | evidence audit |
| EvidenceRef, ObservationRecord, PersonEvidenceIndex | contracts + persona-core validators | evidence repositories | evidence drawer |
| PersonaSnapshot, PersonaRepositoryCommit, PersonaHead, PersonaDocument | contracts + commit policy | persona repositories | profile/version UI |
| PersonaAnswer, AnswerTrace, EvidenceGap | contracts + answer policy | answer repositories | answer UI |
| NumericContentGuardPolicy | contracts + persona-core | policy config/audit | guardrail audit |

## 6. OpenAPI Deferral Rule

OpenAPI is not the active source yet. Generate or fill `openapi.yaml` only after:

- this behavior-level mapping is accepted;
- request and response DTO names are stable in `packages/contracts`;
- persistence side effects for source import are implemented or explicitly marked pending;
- API and frontend agree on route names and envelope shape.

## 7. Drift Checklist

- [ ] Behavior contract updated.
- [ ] Runtime schema updated.
- [ ] Persistence repository/schema updated.
- [ ] API parser/serializer tests updated.
- [ ] Frontend adapter/viewmodel updated.
- [ ] Test fixtures updated.
- [ ] OpenAPI regenerated after behavior contract acceptance.

## 8. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| API envelope final shape | API + Frontend | Keep current shared envelope, document in OpenAPI after route behavior stabilizes |
| Workspace creation route | Product + API | Keep implicit/local workspace for first DB import if current app uses fixed workspace; add explicit create route before multi-workspace UX |
