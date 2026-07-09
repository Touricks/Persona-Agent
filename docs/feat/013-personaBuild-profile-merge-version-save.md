---
type: feat
scope: personaBuild
layers: [db,contracts]
status: completed
date: 2026-06-30
---

# Task 13: Profile Merge and PersonaDocument Version Save

Status: validation pending
Checked At: 2026-06-30 13:54:48 CST
Scope: PersonaMemory v10 backend-owned PersonaDocument version save transaction

## Task

Profile merge and PersonaDocument version save.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/architecture/01-contracts-dto.md` DTO ownership, CandidateObservation, ProfilePatchSignal, ProfileMergePatch, PersonaDocument, PersonaVersionCommit, PersonaHead, and head audit sections.
- `docs/persona_memory_v10/architecture/02-persistence-postgres.md` profile build, provider traces, internal evidence/observation, and persona version/document/head table sections.
- `docs/persona_memory_v10/architecture/06-versioning-retention-restore.md` sections 1-10.
- `specs/013-profile-merge-version-save/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for PersonaDocument version-save persistence architecture
- source docs to audit: `docs/persona_memory_v10/architecture/01-contracts-dto.md`, `02-persistence-postgres.md`, `06-versioning-retention-restore.md`, and `09-testing-quality-gates.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no archived architecture source was migrated

## Implement

- `.specify/feature.json`
- `packages/contracts/README.md`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/profile-build.ts`
- `packages/db/README.md`
- `packages/db/src/profile-build-repository.ts`
- `packages/db/src/profile-build-repository.test.ts`
- `specs/013-profile-merge-version-save/spec.md`
- `specs/013-profile-merge-version-save/plan.md`
- `specs/013-profile-merge-version-save/data-model.md`
- `specs/013-profile-merge-version-save/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Provider gate | not applicable: Task 13 does not call provider-backed behavior |
| Spec Kit subtask list | pass: `specs/013-profile-merge-version-save/tasks.md` with T001-T013 |
| Save-version contract | pass: backend-owned save request/result schemas parse PersonaDocument version-save inputs and completed/no-delta results |
| Version transaction | pass: changed PersonaDocument save creates commit, document, profile blocks, active head, head audit, completed run, and save-version toolcall/step state |
| No-delta behavior | pass: duplicate document hash completes `completed_no_delta` without creating another commit/document |
| Rollback behavior | pass: context-role save is rejected and creates no version/document/head rows |
| Restore boundary | pass: Task 13 writes only `profile_merge_finalize` head movement; restore remains out of scope |
| Module README current | pass for `packages/contracts` and `packages/db` |
| TypeScript file leading comments | pass for added/edited TypeScript files |
| Free custom text input | not applicable; no web UI was added or changed in this slice |

## Commands Run

```bash
.specify/scripts/bash/setup-tasks.sh --json
pnpm contracts:check
pnpm db:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" packages/contracts/src packages/db/src -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" packages/contracts/src packages/db/src -g '!*.test.ts'
rg -n "fetch\\(|/responses|TEXT_API_KEY|TEXT_BASE_URL|TEXT_ENDPOINT_ID|Authorization|Bearer" packages/contracts/src packages/db/src -g '!*.test.ts' -i
rg -n "INSERT INTO persona_version_commits|INSERT INTO persona_documents|INSERT INTO persona_profile_blocks|INSERT INTO persona_heads|INSERT INTO persona_head_move_audits|UPDATE persona_heads" packages/db/src/profile-build-repository.ts -g '!*.test.ts' -i
rg -n "INSERT INTO evidence_refs|INSERT INTO observation_records|INSERT INTO person_evidence_index" packages/db/src/profile-build-repository.ts -g '!*.test.ts' -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/013-profile-merge-version-save packages/contracts packages/db -g '!docs/logs/task_summary/013-profile-merge-version-save.md'
```

## Test Results

- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm db:check`: pass, 4 test files and 16 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 10 test files and 56 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider transport scan: no matches in touched contracts or DB implementation files.
- Version-save write scan: expected matches only for `persona_version_commits`, `persona_documents`, `persona_profile_blocks`, `persona_heads`, and `persona_head_move_audits` inside `ProfileBuildRepository.savePersonaVersion`.
- Evidence/observation write scan: no `evidence_refs`, `observation_records`, or `person_evidence_index` insert code in Task 13.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 13 boundary.

## Unresolved Blockers / Follow-Up

1. Task 14 must implement restore and retention behavior; Task 13 only writes `profile_merge_finalize` head movement.
2. Verification and merge policy internals can feed `savePersonaVersion` later; Task 13 focuses on the transaction boundary.
3. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 13.
