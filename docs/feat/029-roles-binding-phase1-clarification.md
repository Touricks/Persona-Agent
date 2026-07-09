---
type: feat
scope: roles
layers: [contracts,db,api]
status: completed
date: 2026-06-30
---

# Task 029 Summary: Role Registry Binding Phase 1 Clarification

Date: 2026-06-30

## Scope

Implemented the backend/API Phase 1 clarification for Role Registry and Source Speaker Binding.

This task keeps `workspace_roles` as the P0 people registry, exposes only target/context roles through the registry API, and models `other` as a per-source speaker decision that creates no role and no `workspace_role_id`.

## Changes

- Updated source-role contracts with role `note`, target/context registry role schemas, five public binding decisions, bulk binding request/response shapes, and source `bindingStatus`/`canDelete`.
- Added `workspace_roles.note` and speaker binding action compatibility migration.
- Updated `RoleRepository` with target/context role listing, role display field updates, source binding summaries, full-source binding transactions, pending source deletion, and raw artifact pointer clearing.
- Updated `RoleBindingService` with workspace activity touch, raw artifact deletion, pending source deletion, and domain error mapping.
- Added Product API route support for `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId`.
- Added route-local validation error mapping for role/binding-specific error codes such as `ROLE_NOTE_TOO_LONG`, `BINDING_DECISION_INVALID`, and `BINDING_EXISTING_ROLE_REQUIRED`.
- Updated backend, repository, contract, and compatibility tests.
- Updated module READMEs for API, web compatibility state, contracts, and DB.

## Source Lifecycle

- Pending source: not every parsed source speaker has one confirmed decision.
- Processed source: every parsed source speaker has one confirmed decision.
- Pending unbound sources can be deleted.
- Processed source metadata remains in source history and deletion is rejected.
- Raw original artifact references are cleared after successful binding completion when the retention policy requires discard.
- Canonical/product rows needed for future Profile Build remain available.

## Validation

- `npx -y pnpm@9.15.4 typecheck` passed.
- `npx -y pnpm@9.15.4 test` passed: 23 files, 135 tests.
- `npx -y pnpm@9.15.4 lint` passed.
- `git diff --check` passed.

## Drift Scan

- No production `Unknown`, `Ignore`, `Create other`, `Bind 说话人`, or `Other roles` UI strings remain in the touched role/shell implementation files.
- Remaining `unknown`/`ignore` matches are TypeScript `unknown` types, canonical message enum values, migration compatibility values, or tests that assert legacy rejection.
- Remaining `mock` matches are test-only fetch/provider boundary mocks.

## Remaining Risks

- The workspace Roles page is still a transitional frontend compatibility surface. Full source-level bulk binding UX, role editing UX, and pending/processed source grouping remain a later frontend phase.
- `other` remains in lower-level persistence compatibility and downstream profile-build/chat read types where older architecture still allows legacy rows; the Role Registry API filters it out.
