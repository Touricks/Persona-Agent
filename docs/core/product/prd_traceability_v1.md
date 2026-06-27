# PRD Traceability V1

Status: Accepted
Owner: Product + QA
Last Updated: 2026-06-27
Applies To: PRD goal to architecture/test mapping
Depends On: `product_scope_v1.md`, `../../prd/PRD_v8.md`, `../../prd/Appendix_v8.md`
Blocks: Test strategy and implementation slice acceptance
Decision State: Accepted

## 1. Executive Summary

This document maps PRD goals to architecture documents, behavior contracts, and
test gates. It makes PRD alignment review mandatory after every implementation
phase.

## 2. Current Reality

The Stage2 design identifies runtime, persistence, queue, and implementation
slice boundaries. This traceability map makes those boundaries visible inside
`docs/core/` so database import work has a stable contract baseline.

## 3. Traceability Matrix

| PRD Area | Core Doc | Contract/Test Gate |
| --- | --- | --- |
| Import and canonical timeline | `architecture/domain_v1.md`, `contracts/contract_mapping_v1.md` | source import integration, stable message ids |
| Person registry and binding | `architecture/domain_v1.md`, `contracts/contract_mapping_v1.md` | unconfirmed speaker block |
| Analysis lens | `architecture/domain_v1.md` | lens role separation |
| Evidence windows | `architecture/runtime_flow_v1.md` | deterministic window fixture |
| Provider output contract | `architecture/agent_v1.md`, `contracts/contract_mapping_v1.md` | forbidden field rejection |
| Numeric guard | `architecture/agent_v1.md`, `testing/test_strategy_v1.md` | numeric guard fixtures |
| Quote validation | `architecture/domain_v1.md` | quote mismatch rejection |
| Evidence/observation/index | `architecture/domain_v1.md` | duplicate evidence dedupe |
| Aggregation | `architecture/domain_v1.md` | system-computed evidence summary |
| Snapshot commit | `architecture/runtime_flow_v1.md` | head atomicity and reproducibility |
| PersonaDocument | `architecture/frontend_v1.md`, `contracts/contract_mapping_v1.md` | commit-pinned document read |
| Persona answer | `architecture/agent_v1.md`, `contracts/contract_mapping_v1.md` | answer commit coverage |
| `/test` audit | `architecture/frontend_v1.md`, `testing/e2e_plan_v1.md` | audit trace visibility |
| Workspace governance | `architecture/security_v1.md` | export/purge tests |

## 4. Phase Review Rule

After each PRD phase implementation:

- compare shipped behavior with `docs/prd/PRD_v8.md`;
- compare tests with `docs/prd/Appendix_v8.md` gates;
- update touched module READMEs;
- record any scope drift as an assigned open decision before continuing.

## 5. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| P1 roadmap tracking location | Product | Keep P1 in PRD/Appendix until P0 runtime is stable |

## 6. Related Docs

- `product_scope_v1.md`
- `../testing/test_strategy_v1.md`
