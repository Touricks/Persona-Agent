# Agent And Provider V1

Status: Accepted
Owner: AI + Backend
Last Updated: 2026-06-27
Applies To: Provider-backed extraction and answer behavior
Depends On: `domain_v1.md`, `runtime_flow_v1.md`, `../contracts/contract_mapping_v1.md`, `../../reference/`
Blocks: Provider-backed implementation slices
Decision State: Accepted

## 1. Executive Summary

The system is deterministic-service first. The external provider proposes local
candidate observations or answer text; deterministic services own schema
validation, numeric guard, quote validation, domain assignment, aggregation,
commit movement, and final evidence boundaries.

## 2. Current Reality

Provider examples live under `docs/reference/responseAPI_example/`. Current
provider-backed code must be treated as an external boundary and checked through
`.env` before provider-backed implementation begins.

## 3. Target State

### 3.1 AI vs Deterministic Split

| Capability | Owner |
| --- | --- |
| Window selection | deterministic service |
| CandidateObservation proposal | provider |
| Provider schema parsing | deterministic service |
| Forbidden field rejection | deterministic service |
| Numeric content guard | deterministic service |
| Quote and window membership validation | deterministic service |
| Person/domain/pattern injection | deterministic service |
| Aggregation and lifecycle | deterministic service |
| Persona commit/head movement | deterministic service |
| Answer retrieval context | deterministic service |
| Answer wording | provider when evidence-backed; deterministic bounded/no-answer allowed |

## 4. Contracts / Interfaces

| Interface | Requirement | Owner |
| --- | --- | --- |
| Provider health check | Check `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, `TEXT_API_KEY` before provider-backed work | AI/Backend |
| Provider request builder | Uses window, lens, domain schema, and policy version | `packages/ai` |
| Provider output schema | `additionalProperties: false`; no forbidden fields | `packages/contracts` / `packages/ai` |
| Provider trace | Persist redacted request/response audit | Data/Worker |
| Answer trace | Persist commit id, retrieval context, evidence gaps | API/Data |

## 5. Implementation Slices

| Slice | AI scope | Notes |
| --- | --- | --- |
| Provider readiness | health check and redacted diagnostics | Required before provider code edits |
| Provider extraction | request builder, trace persistence, parse status | Candidate only |
| Observation validation | deterministic acceptance/rejection | No provider truth shortcut |
| Persona answer | commit-pinned retrieval and answer trace | No answer without commit |

## 6. Acceptance Tests

- Provider unavailable state pauses provider-backed implementation.
- Forbidden provider fields are rejected.
- Provider output cannot reference window-outside messages.
- Answer cannot use CandidateObservation directly.
- Evidence gaps produce bounded/no-answer behavior.

## 7. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Provider retry budget | AI/Backend | Start with queue defaults from `queue_runtime_v1`; tune after metrics |
| Provider cost SLO | Product/AI | Observe in MVP; do not make release gate until baseline exists |

## 8. Related Docs

- `../../reference/README.md`
- `../testing/test_strategy_v1.md`
