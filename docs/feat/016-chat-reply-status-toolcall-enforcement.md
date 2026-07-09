---
type: feat
scope: chat
layers: [contracts,infra]
status: completed
date: 2026-06-30
---

# Task 16: Reply Status Toolcall Enforcement

Status: passed
Checked At: 2026-06-30 14:33:49 CST
Scope: PersonaMemory v10 reply-status policy tool and final-reply status gate

## Task

Reply-status toolcall enforcement.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/architecture/01-contracts-dto.md` sections 1-2 and reply-status/final-output contract sections.
- `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md` sections 6-7 and 11.
- `docs/persona_memory_v10/product/PRD_v10.md` section 8 Persona Chat reply status and DeepAgent boundaries.
- `specs/016-reply-status-toolcall-enforcement/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.

## Implement

- `.specify/feature.json`
- `packages/contracts/README.md`
- `packages/contracts/src/chat.ts`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/deepagent-runtime/README.md`
- `packages/deepagent-runtime/package.json`
- `packages/deepagent-runtime/src/index.ts`
- `packages/deepagent-runtime/src/reply-status-enforcement.test.ts`
- `packages/provider-surface/README.md`
- `packages/provider-surface/src/index.ts`
- `specs/016-reply-status-toolcall-enforcement/spec.md`
- `specs/016-reply-status-toolcall-enforcement/plan.md`
- `specs/016-reply-status-toolcall-enforcement/data-model.md`
- `specs/016-reply-status-toolcall-enforcement/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Provider gate | not applicable: Task 16 adds enforcement helpers and no provider transport |
| Spec Kit subtask list | pass: `specs/016-reply-status-toolcall-enforcement/tasks.md` with T001-T015 |
| Contract parsers | pass: reply-status tool input and final reply provider input schemas parse through contracts |
| Provider surface alignment | pass: reply-status and final-reply input parser refs point to contracts-owned schemas |
| Status policy tool | pass: answered, clarification, and insufficient-profile branches are deterministic tool output |
| Status-before-final gate | pass: final reply input builder throws without `assess_persona_reply_status` output |
| No final status overwrite | pass: final provider output parsing rejects model-authored `replyStatus` |
| Module README current | pass for `packages/contracts`, `packages/deepagent-runtime`, and `packages/provider-surface` |
| TypeScript file leading comments | pass for added/edited TypeScript files |
| Free custom text input | not applicable; no web UI was added or changed in this slice |

## Commands Run

```bash
.specify/scripts/bash/setup-tasks.sh --json
pnpm contracts:check
pnpm provider-surface:check
pnpm deepagent-runtime:check
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" packages/contracts/src packages/deepagent-runtime/src packages/provider-surface/src -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" packages/contracts/src packages/deepagent-runtime/src packages/provider-surface/src -g '!*.test.ts'
rg -n "fetch\\(|/responses|TEXT_API_KEY|TEXT_BASE_URL|TEXT_ENDPOINT_ID|Authorization|Bearer" packages/contracts/src/chat.ts packages/deepagent-runtime/src packages/provider-surface/src/index.ts -g '!*.test.ts' -i
rg -n "buildPersonaReplyGenerateInput|assessPersonaReplyStatus|parsePersonaChatFinalOutput|replyStatus|lockedReplyStatus|personaChatFinalOutputSchema|personaReplyGenerateInputSchema" packages/deepagent-runtime/src/index.ts packages/contracts/src/chat.ts packages/provider-surface/src/index.ts -g '!*.test.ts'
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/016-reply-status-toolcall-enforcement packages/contracts packages/deepagent-runtime packages/provider-surface -g '!docs/logs/task_summary/016-reply-status-toolcall-enforcement.md'
```

## Test Results

- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm provider-surface:check`: pass, 1 test file and 6 tests.
- `pnpm deepagent-runtime:check`: pass, 2 test files and 7 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 13 test files and 67 tests.
- `pnpm lint`: pass.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider transport scan: expected existing `TEXT_ENDPOINT_ID` metadata matches in `packages/provider-surface/src/index.ts`; no fetch, `/responses`, authorization, or secret usage in Task 16 runtime code.
- Status scan: expected matches show `buildPersonaReplyGenerateInput` reads `statusToolCall.decision.status`, final output uses `personaChatFinalOutputSchema`, and provider-surface rejects final reply schemas containing `replyStatus`; existing chat message/trace schemas still contain tool-owned `replyStatus`.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 16 boundary.

## Unresolved Blockers / Follow-Up

1. Task 17 must persist Persona Chat sessions, messages, tool calls, and traces using the locked status.
2. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 16.
