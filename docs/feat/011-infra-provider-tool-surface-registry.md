---
type: feat
scope: infra
layers: [contracts,infra]
status: completed
date: 2026-06-30
---

# Task 11: Provider and Tool Surface Registry

Status: completed
Checked At: 2026-06-30 13:31:42 CST
Scope: PersonaMemory v10 repository-controlled provider prompt, JSON schema, tool surface, caller-permission, and DeepAgent config registry

## Task

Provider/tool surface registry.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/product/PRD_v10.md` sections for provider/tool/DeepAgent boundaries, profile-grounded chat, reply-status toolcall, and prompt/schema governance.
- `docs/persona_memory_v10/architecture/08-prompt-tool-surface-registry.md` all sections.
- `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md` all sections.
- `docs/reference/README.md`.
- `docs/reference/responseAPI_example/POST.md`.
- `docs/reference/responseAPI_example/json_schema/post.md`.
- `docs/reference/responseAPI_example/json_schema/return.md`.
- `specs/011-provider-tool-surface-registry/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-tasks/SKILL.md`.
- `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.agents/skills/speckit-implement/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/SKILL.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/core_template/README.md`.
- `/Users/carrick/.codex/skills/architecture-migration/references/migration-report.md`.

## Architecture Migration Routing Decision

- current task type: implementation synchronization for provider/tool surface governance architecture
- source docs to audit: `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md`, `08-prompt-tool-surface-registry.md`, `09-testing-quality-gates.md`, and `11-technical-stack-and-preflight.md`
- target docs/core path: not applicable; this checkout uses `docs/persona_memory_v10/` as the v10 target standard
- will modify docs/core: no
- local references used: architecture-migration skill template README and migration report template
- migration report required: no; no archived architecture source was migrated

## Implement

- `.specify/feature.json`
- `package.json`
- `packages/provider-surface/README.md`
- `packages/provider-surface/package.json`
- `packages/provider-surface/src/index.ts`
- `packages/provider-surface/src/provider-surface.test.ts`
- `specs/011-provider-tool-surface-registry/spec.md`
- `specs/011-provider-tool-surface-registry/plan.md`
- `specs/011-provider-tool-surface-registry/data-model.md`
- `specs/011-provider-tool-surface-registry/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Provider gate | pass: `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` were present without printing secrets; `/responses` returned HTTP 200, response status `completed`, and text output `OK` |
| Spec Kit subtask list | pass: `specs/011-provider-tool-surface-registry/tasks.md` with T001-T017 |
| Prompt registry | pass: repository-owned prompt templates cover profile extraction and final reply generation without mutable external tags |
| Schema registry | pass: model-facing extraction and final-reply schemas are closed and reference contracts parser names |
| Tool registry | pass: active profile build, profile read, reply-status, final reply, workflow-control, and agent-chat import surfaces are registered once |
| Caller permissions | pass: workflow-control surfaces are not callable by ordinary `persona_chat` |
| Reply-status boundary | pass: final reply schema excludes `replyStatus`; status remains a prior policy tool output |
| Product truth boundary | pass: Task 11 introduces no DB, queue, provider transport, profile merge, PersonaDocument, PersonaVersionCommit, or PersonaHead behavior |
| Module README current | pass for `packages/provider-surface` |
| TypeScript file leading comments | pass for added/edited TypeScript files |
| Free custom text input | not applicable; no web UI was added or changed in this slice |

## Commands Run

```bash
node <provider gate presence probe>
node <provider /responses health probe>
.specify/scripts/bash/setup-tasks.sh --json
pnpm provider-surface:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" packages/provider-surface/src -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" packages/provider-surface/src -g '!*.test.ts'
rg -n "fetch\\(|/responses|TEXT_API_KEY|TEXT_BASE_URL|TEXT_ENDPOINT_ID|Authorization|Bearer" packages/provider-surface/src package.json packages/provider-surface/package.json -i
rg -n "\\b(latest|prod|production|external:|provider-console|prompt-hub)\\b" packages/provider-surface/src -g '!*.test.ts' -i
rg -n "persona_version_commits|persona_documents|persona_heads|provider_traces|evidence_refs|observation_records|INSERT INTO|UPDATE " packages/provider-surface/src -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/011-provider-tool-surface-registry packages/provider-surface -g '!docs/logs/task_summary/011-provider-tool-surface-registry.md'
```

## Test Results

- `pnpm provider-surface:check`: pass, 1 test file and 6 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 10 test files and 48 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider request-code scan: no `fetch`, `/responses`, key/base-url/header code, or bearer usage in `packages/provider-surface`; Task 11 registry does not implement provider transport.
- Mutable prompt tag scan: one expected match, the guard regex inside `findMutablePromptReferences`; registry data contains no mutable external prompt tags.
- DB/product write-code scan: no product table names or SQL write statements in `packages/provider-surface`.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 11 boundary.

## Unresolved Blockers / Follow-Up

1. Task 12 must implement provider-backed extraction against these registry ids and must run provider health before coding.
2. Runtime Zod adapters for individual profile read and workflow-control tool inputs can be added when each tool implementation lands.
3. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 11.
