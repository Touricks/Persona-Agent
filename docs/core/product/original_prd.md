# Original PRD Index

Status: Accepted
Owner: Product
Last Updated: 2026-06-27
Applies To: Persona Agent v8 source materials
Depends On: `../../prd/PRD_v8.md`, `../../prd/Appendix_v8.md`
Blocks: Product scope, traceability, implementation planning
Decision State: Accepted

## 1. Executive Summary

Persona Agent v8 is defined by `docs/prd/PRD_v8.md`: an evidence-grounded
persona memory product that turns Feishu or JSONL conversations into canonical
conversation evidence, validates local observations, aggregates them into
immutable persona snapshots, and answers questions against a pinned commit.

## 2. Source Materials

| Source | Role | Authority |
| --- | --- | --- |
| `docs/prd/PRD_v8.md` | Product source of truth | Primary |
| `docs/prd/Appendix_v8.md` | Quality metrics, roadmap gates, DTO consumer matrix | Supplemental |
| `docs/reference/README.md` | Reference usage rules | Required for Feishu/provider work |
| `docs/reference/input_example/feishu_input.txt` | Feishu transcript-style fixture | Fixture only |
| `docs/reference/responseAPI_example/` | Provider API examples | Provider protocol reference |
| `docs/self-use/stage2_docs/runtime_flow_v1.md` | Stage2 runtime execution design | Input to core architecture |
| `docs/self-use/stage2_docs/persistence_design_v1.md` | Stage2 persistence design | Input to core architecture |
| `docs/self-use/stage2_docs/queue_runtime_v1.md` | Stage2 queue design | Input to core architecture |
| `docs/self-use/stage2_docs/implementation_slices_v1.md` | Stage2 slice design | Input to core architecture |

## 3. Current Reality

The repository is a TypeScript monorepo with a v8 Phase 0 shell. Existing API
routes and web pages demonstrate contracts and user flows, but database-backed
runtime persistence and queue-backed execution are not complete.

## 4. Target State

The implementation source of truth is:

```text
PRD and Appendix
-> docs/core product/domain/runtime/contracts/security/testing
-> implementation slices
-> code, migrations, tests
```

## 5. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Full OpenAPI generation timing | API + Frontend | Defer until behavior-level `contract_mapping_v1.md` is accepted |
| Production auth model | Product + Security | Keep local MVP auth-light; block external exposure until security review |

## 6. Related Docs

- `product_scope_v1.md`
- `prd_traceability_v1.md`
- `../contracts/contract_mapping_v1.md`
