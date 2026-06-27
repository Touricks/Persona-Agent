# Phase 6 US4 Alignment Review

Date: 2026-06-27

## PRD Anchors Checked

- `PRD_v8.md` P0-20 / P0-21 / P0-23: immutable snapshot commits, PersonaDocument from a specified commit, Evidence Drawer trace to source quote.
- `PRD_v8.md` workflow steps 18-22: atomic commit, head movement after commit success, PersonaDocumentBuilder, Profile/Evidence Drawer/Version History, correction as canonical conversation message.
- `PRD_v8.md` sections 8.25-8.28: `PersonaSnapshot`, `PersonaRepositoryCommit`, `PersonaHead`, `PersonaDocument`.
- `Appendix_v8.md` metrics: Commit Atomicity Failure, Snapshot Read Reproducibility, Restore Commit Correctness, Lifecycle Misuse Rate, Evidence Drawer Depth.

## Alignment Results

| Area | Result | Evidence |
| --- | --- | --- |
| Commit atomicity | Aligned for core service behavior. Snapshot build failure returns the prior head and does not finalize a new head. | `tests/integration/persona-commit-atomicity.test.ts`, `packages/persona-core/src/versioning/commit-service.ts` |
| Commit reproducibility | Aligned for deterministic commit/hash/snapshot ids from canonical JSON inputs. | `packages/persona-core/src/versioning/commit-manifest.ts`, `tests/integration/persona-commit-atomicity.test.ts` |
| Restore commit | Aligned. Restore creates a new `restore` commit from target snapshots, parents it to current commit, and preserves target/current commit objects. | `tests/integration/persona-restore.test.ts`, `packages/persona-core/src/versioning/restore-service.ts` |
| PersonaDocument read | Aligned for explicit commit reads. Assembler rejects mismatched commit/snapshot pairs and produces a read model pinned to `personaCommitId`. | `tests/integration/persona-document-read.test.ts`, `packages/persona-core/src/snapshot/persona-document.ts` |
| Correction path | Aligned for canonical-message-first behavior and child `user_correction` commit creation. | `tests/integration/persona-correction-commit.test.ts`, `apps/web/app/persona/[personId]/corrections.tsx` |
| Lifecycle display | Aligned. UI-facing lifecycle policy renders product-state copy and tests reject probability/score wording. | `tests/unit/lifecycle-display-policy.test.ts`, `packages/persona-core/src/policies/lifecycle-display-policy.ts` |
| Evidence Drawer | Aligned for trace depth when supplied evidence trace data is loaded: ObservationRecord -> EvidenceRef -> EvidenceWindow -> source span -> quote. | `tests/e2e/persona-profile-evidence.spec.ts`, `apps/web/app/persona/[personId]/evidence-drawer.tsx` |
| Version History UI | Aligned for visible commit history and restore confirmation. Restore action creates a new restore commit through API. | `tests/e2e/version-history.spec.ts`, `apps/web/app/persona/[personId]/versions.tsx` |
| `/test` audit | Aligned for route/contract/guardrail visibility. | `tests/e2e/test-audit.spec.ts`, `apps/api/src/routes/audit.ts`, `apps/web/app/test/page.tsx` |

## Boundary Notes

- DB-backed persistence is not complete in this phase. The repo now has Drizzle persona tables and `PersonaRepository` boundaries, but `getDb()` and runtime transaction wiring remain future persistence work.
- API persona routes are DTO-driven: callers submit the commit/document/restore inputs and receive schema-validated outputs. They do not embed sample persona data and do not use internal module substitution.
- Web version history is built from API responses in the current browser session. This is acceptable for Phase 6 UI validation, but final runtime history must be backed by `PersonaRepository` before release.

## Required Follow-Up Before Final Release

- Wire `PersonaRepository.saveCommit()` to real Postgres transactions so commit, snapshots, documents, and head update finalize atomically.
- Add DB-backed GET endpoints for active/specified `PersonaDocument`, head lookup, and commit history.
- Connect Evidence Drawer to persisted ObservationRecord/EvidenceRef/EvidenceWindow/source-message reads instead of requiring manually loaded trace JSON.
