# Docs/Core Architecture Package

Status: Accepted
Owner: Project team
Last Updated: 2026-06-27
Applies To: `person-agent` v8 restart
Depends On: `../prd/PRD_v8.md`, `../prd/Appendix_v8.md`
Blocks: Database import implementation, runtime wiring, API contract implementation
Decision State: Accepted

## 1. Purpose

`docs/core/` is the implementation-facing architecture package for Persona Agent
v8. It turns the PRD and Stage2 execution designs into stable engineering
contracts before database import, queue runtime, and UI implementation work.

The product source of truth remains `docs/prd/PRD_v8.md`. This package records
how the product decisions map to domain ownership, runtime flow, behavior-level
API contracts, security boundaries, implementation slices, and tests.

## 2. Reading Order

1. `product/original_prd.md`
2. `product/product_scope_v1.md`
3. `product/prd_traceability_v1.md`
4. `architecture/domain_v1.md`
5. `architecture/runtime_flow_v1.md`
6. `contracts/contract_mapping_v1.md`
7. `architecture/backend_v1.md`
8. `architecture/frontend_v1.md`
9. `architecture/agent_v1.md`
10. `architecture/security_v1.md`
11. `testing/test_strategy_v1.md`
12. `testing/e2e_plan_v1.md`
13. `implementation/slices/db_import_foundation_slice_v1.md`
14. `implementation/runbook_local_dev.md`

## 3. Contract Status

`contracts/contract_mapping_v1.md` is the current behavior-level API contract.
OpenAPI is intentionally deferred until the behavior-level contract is accepted.

## 4. Implementation Gate

Implementation may start when the relevant slice can cite:

- product scope and non-goals;
- domain source of truth and lifecycle;
- runtime happy path and failure behavior;
- behavior-level API contract;
- persistence and audit ownership;
- security boundary;
- required tests and fixtures.

Database import work starts with
`implementation/slices/db_import_foundation_slice_v1.md`.
