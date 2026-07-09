---
type: feat
scope: personaBuild
layers: [contracts,db]
status: completed
date: 2026-07-01
---

# Task 034 Summary: Profile Build Candidate Verification Phase 2

Date: 2026-07-01

## Scope

Implemented Phase 2 only: durable candidate observation and verification read model for Profile Build explainability.

This task lets the backend answer what was extracted, accepted, or rejected from durable repository-owned rows instead of treating raw provider output as product truth.

## Changes

- Added candidate verification read DTOs for candidate observations, verification results, domain summaries, and profile-build candidate detail.
- Extended Trace Console Profile Build detail and web explainability contracts with `candidateDetail`.
- Added backend-owned DTO metadata so provider output cannot author validation status, rejection reasons, target ids, evidence ids, or trace issue ids.
- Added a repository-level verifier that maps parsed provider candidate signals into `evidence_refs`, `observation_records`, `person_evidence_index`, and `trace_issues`.
- Enforced verifier rules for build-scope messages, quote matching, confirmed speaker bindings, target role ownership, context counterpart limits, `other` exclusion, unsupported numeric/frequency claims, duplicate dedupe, and backend-generated rejection reasons.
- Extended Profile Build trace detail reads with candidate summaries grouped by target role and five-domain profile section.
- Updated the web explainability adapter so five-domain progress is derived from durable `candidateDetail.summaries` when verification rows exist.
- Updated module READMEs for `apps/api`, `apps/web`, `packages/contracts`, and `packages/db`.

## Boundaries

- Did not implement automatic worker orchestration for extraction or verification.
- Did not implement merge.
- Did not save PersonaDocument versions.
- Did not move Persona heads.
- Did not implement retention cleanup execution.
- Did not implement Profile Preview dashboard.
- Did not create `/test`.
- Did not expose raw private source text beyond the existing read models.
- Did not let provider output create PersonaDocument, PersonaVersionCommit, PersonaHead, profile blocks, or profile truth directly.

## Validation

- `npx -y pnpm@9.15.4 typecheck` passed.
- `npx -y pnpm@9.15.4 test` passed: 27 files, 169 tests.
- `npx -y pnpm@9.15.4 lint` passed.
- `git diff --check` passed.

## Drift Scan Notes

- `TODO|FIXME|stub|placeholder|mock|fake|dummy` scan over `apps/api/src`, `apps/web/src`, `packages/contracts/src`, and `packages/db/src` found no production mock/fake verifier behavior.
- `placeholder` remains in `ProfilePreviewPlaceholderPage`, which is the intentional Phase 1 boundary for the future Profile Preview dashboard.
- `mock` and `stub` appear in Vitest files only for external `fetch` or global browser boundary tests.

## Known Gaps For Later Phases

- The worker still does not automatically call provider extraction or the verifier for every build run.
- Merge, candidate review policy, PersonaDocument save, head movement, and retention cleanup are still not connected to the build worker.
- Profile Preview still has no active PersonaDocument dashboard.
- Trace Console has durable candidate detail available through the response, but no dedicated candidate detail UI yet.
