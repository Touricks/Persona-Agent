---
type: feat
scope: personaBuild
layers: [db,contracts]
status: completed
date: 2026-06-30
---

# Task 14: Restore and Retention

Status: passed
Checked At: 2026-06-30 14:10:45 CST
Scope: PersonaMemory v10 active-head restore and discard-after-merge retention cleanup

## Task

Restore and retention.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/architecture/06-versioning-retention-restore.md` restore, retention, and source discard requirements.
- `docs/persona_memory_v10/architecture/02-persistence-postgres.md` source, canonical message, persona version, persona document, head, and audit table contracts.
- `specs/014-restore-retention/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.

## Implement

- `.specify/feature.json`
- `packages/contracts/README.md`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/profile-build.ts`
- `packages/db/README.md`
- `packages/db/src/profile-build-repository.ts`
- `packages/db/src/profile-build-repository.test.ts`
- `specs/014-restore-retention/spec.md`
- `specs/014-restore-retention/plan.md`
- `specs/014-restore-retention/data-model.md`
- `specs/014-restore-retention/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Provider gate | not applicable: Task 14 does not call provider-backed behavior |
| Spec Kit subtask list | pass: `specs/014-restore-retention/tasks.md` with T001-T013 |
| Restore contract | pass: backend-owned restore request/result schemas parse restored head and durable audit DTOs |
| Retention contract | pass: backend-owned retention cleanup result schema parses discarded source ids and redacted message counts |
| Restore transaction | pass: restore validates target commit scope, moves `persona_heads`, and appends `persona_head_move_audits(reason='restore')` |
| Restore no-new-version boundary | pass: restore tests assert commit, document, profile-block, and head row counts do not increase |
| Retention cleanup | pass: cleanup marks discard-after-merge sources discarded, clears storage pointers, and redacts canonical messages |
| PersonaDocument retention | pass: cleanup tests assert PersonaDocument, version commit, head, audit, and profile block rows remain readable |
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
rg -n "restorePersonaHead|cleanupSourceRetentionAfterMerge|INSERT INTO persona_version_commits|INSERT INTO persona_documents|INSERT INTO persona_profile_blocks|INSERT INTO persona_heads|INSERT INTO persona_head_move_audits|UPDATE persona_heads|UPDATE source_documents|UPDATE canonical_conversation_messages" packages/db/src/profile-build-repository.ts -i
rg -n "INSERT INTO persona_version_commits|INSERT INTO persona_documents|INSERT INTO persona_profile_blocks" packages/db/src/profile-build-repository.ts
rg -n "UPDATE persona_documents|DELETE FROM persona_documents|DELETE FROM persona_version_commits|DELETE FROM persona_profile_blocks|UPDATE persona_version_commits|UPDATE persona_profile_blocks" packages/db/src/profile-build-repository.ts -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/014-restore-retention packages/contracts packages/db -g '!docs/logs/task_summary/014-restore-retention.md'
```

## Test Results

- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm db:check`: pass, 4 test files and 18 tests after adding the missing restore audit row mapper.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 10 test files and 58 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider transport scan: no matches in touched contracts or DB implementation files.
- Restore/write scan: expected matches only for existing Task 13 version-save inserts, Task 14 head restore audit insert, and source/canonical retention updates.
- PersonaDocument/version destructive-write scan: no update/delete matches for PersonaDocuments, PersonaVersionCommits, or PersonaProfileBlocks.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 14 boundary.

## Unresolved Blockers / Follow-Up

1. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 14.
