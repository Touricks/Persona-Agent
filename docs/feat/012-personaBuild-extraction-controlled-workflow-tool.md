---
type: feat
scope: personaBuild
layers: [worker,contracts]
status: completed
date: 2026-06-30
---

# Task 12: Extraction as Controlled Workflow Tool

Status: validation pending
Checked At: 2026-06-30 13:45:49 CST
Scope: PersonaMemory v10 provider-backed profile extraction as a controlled workflow tool with trace-only persistence

## Task

Extraction as controlled workflow tool.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/architecture/05-profile-build-workflow.md` sections 1-13.
- `docs/persona_memory_v10/architecture/08-prompt-tool-surface-registry.md` sections 1-8.
- `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md` extraction/tool registry sections from the current Task 11 read.
- `docs/persona_memory_v10/product/PRD_v10.md` quality gates C and G.
- `docs/reference/README.md`.
- `docs/reference/responseAPI_example/POST.md`.
- `specs/012-extraction-controlled-workflow-tool/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-tasks/SKILL.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-implement/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/core_template/README.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/migration-report.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for profile extraction provider/tool workflow architecture
- source docs to audit: `docs/persona_memory_v10/architecture/05-profile-build-workflow.md`, `08-prompt-tool-surface-registry.md`, `09-testing-quality-gates.md`, and `11-technical-stack-and-preflight.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no archived architecture source was migrated

## Implement

- `.specify/feature.json`
- `apps/worker/README.md`
- `apps/worker/package.json`
- `apps/worker/src/index.ts`
- `apps/worker/src/profile-extraction-provider.ts`
- `apps/worker/src/profile-extraction-service.ts`
- `apps/worker/src/queue-runtime.test.ts`
- `packages/contracts/README.md`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/profile-build.ts`
- `packages/db/README.md`
- `packages/db/src/profile-build-repository.ts`
- `packages/db/src/profile-build-repository.test.ts`
- `pnpm-lock.yaml`
- `specs/012-extraction-controlled-workflow-tool/spec.md`
- `specs/012-extraction-controlled-workflow-tool/plan.md`
- `specs/012-extraction-controlled-workflow-tool/data-model.md`
- `specs/012-extraction-controlled-workflow-tool/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Provider gate | pass: `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` were present without printing secrets; `/responses` returned HTTP 200, response status `completed`, and text output `OK` |
| Spec Kit subtask list | pass: `specs/012-extraction-controlled-workflow-tool/tasks.md` with T001-T017 |
| Extraction contract | pass: `ProfileExtractionSignalSet` parses narrow candidate signals and rejects backend-owned fields |
| Provider trace contract | pass: `ProviderTrace` records backend-owned provider audit fields |
| DB trace persistence | pass: repository prepares canonical extraction input and records provider trace, extract step, and workflow toolcall transactionally |
| Worker provider boundary | pass: worker extraction service uses an injected `ProfileExtractionProvider`; tests mock only that external boundary |
| Registry usage | pass: extraction service resolves `profile.extract.signal.v1` prompt/schema/surface metadata from `packages/provider-surface` |
| Product memory boundary | pass: Task 12 tests verify no evidence refs, observation records, PersonaDocuments, PersonaVersionCommits, or PersonaHeads are written |
| Module README current | pass for `apps/worker`, `packages/contracts`, and `packages/db` |
| TypeScript file leading comments | pass for added/edited TypeScript files |
| Free custom text input | not applicable; no web UI was added or changed in this slice |

## Commands Run

```bash
node <provider gate presence and /responses health probe>
.specify/scripts/bash/setup-tasks.sh --json
pnpm install
pnpm contracts:check
pnpm db:check
pnpm worker:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps/worker/src packages/contracts/src packages/db/src -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" apps/worker/src packages/contracts/src packages/db/src -g '!*.test.ts'
rg -n "fetch\\(|/responses|TEXT_API_KEY|TEXT_BASE_URL|TEXT_ENDPOINT_ID|Authorization|Bearer" apps/worker/src packages/contracts/src packages/db/src -g '!*.test.ts' -i
rg -n "persona_documents|persona_version_commits|persona_heads|evidence_refs|observation_records|INSERT INTO evidence_refs|INSERT INTO observation_records|INSERT INTO persona_documents|INSERT INTO persona_version_commits|INSERT INTO persona_heads" apps/worker/src packages/db/src/profile-build-repository.ts -g '!*.test.ts' -i
rg -n "\\b(latest|prod|production|external:|provider-console|prompt-hub)\\b" apps/worker/src packages/contracts/src packages/db/src -g '!*.test.ts' -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/012-extraction-controlled-workflow-tool apps/worker packages/contracts packages/db -g '!docs/logs/task_summary/012-extraction-controlled-workflow-tool.md'
```

## Test Results

- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm db:check`: pass, 4 test files and 13 tests.
- `pnpm worker:check`: pass, 1 test file and 8 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 10 test files and 53 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider transport scan: expected matches only in `apps/worker/src/profile-extraction-provider.ts` for the Responses client and existing `apps/worker/src/errors.ts` secret redaction; provider gate passed before coding.
- Product-memory write scan: no evidence ref, observation record, PersonaDocument, PersonaVersionCommit, or PersonaHead write code in Task 12 implementation.
- Mutable prompt tag scan: no matches in touched implementation files.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 12 boundary.

## Unresolved Blockers / Follow-Up

1. Task 13 must verify candidate signals, merge profile patches, and save PersonaDocument versions.
2. Task 12 intentionally does not write `evidence_refs`, `observation_records`, `persona_documents`, `persona_version_commits`, or `persona_heads`.
3. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 12.
