---
type: feat
scope: chat
layers: [db,contracts]
status: completed
date: 2026-06-30
---

# Task 17: Persona Chat Trace Persistence

Status: passed
Checked At: 2026-06-30 14:43:29 CST
Scope: PersonaMemory v10 Persona Chat session, message, toolcall, and trace persistence

## Task

Persona Chat trace persistence.

## Read

- `AGENTS.md` provider gate, module README discipline, TypeScript source comment rule, testing policy, no mock final-chain gate, and validation policy.
- `/Users/carrick/.codex/attachments/37aac6f8-600d-44e1-9077-901f2a7210eb/goal-objective.md`.
- `docs/persona_memory_v10/architecture/02-persistence-postgres.md` Persona Chat session, message, toolcall, and trace table sections.
- `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md` trace requirements and testing gates.
- `docs/persona_memory_v10/product/PRD_v10.md` trace and audit requirements.
- `specs/017-persona-chat-trace-persistence/spec.md`, `plan.md`, `data-model.md`, and `tasks.md`.

## Implement

- `.specify/feature.json`
- `packages/contracts/README.md`
- `packages/contracts/src/chat.ts`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/db/README.md`
- `packages/db/package.json`
- `packages/db/src/index.ts`
- `packages/db/src/persona-chat-trace-repository.ts`
- `packages/db/src/persona-chat-trace-repository.test.ts`
- `specs/017-persona-chat-trace-persistence/spec.md`
- `specs/017-persona-chat-trace-persistence/plan.md`
- `specs/017-persona-chat-trace-persistence/data-model.md`
- `specs/017-persona-chat-trace-persistence/tasks.md`

## Acceptance

| Gate | Result |
|---|---|
| Provider gate | not applicable: Task 17 persists chat trace state and no provider transport |
| Spec Kit subtask list | pass: `specs/017-persona-chat-trace-persistence/tasks.md` with T001-T013 |
| Contract parsers | pass: Persona Chat session and tool-call schemas parse persisted DTOs |
| Session creation | pass: repository creates/reuses Persona Agent rows and creates active chat sessions for target roles |
| Turn transaction | pass: user message, tool calls, chat trace, and persona message persist atomically |
| Reply status ownership | pass: saved reply status must match `assess_persona_reply_status` tool output |
| Rollback behavior | pass: missing or mismatched reply-status tool calls roll back the chat turn |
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
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" packages/contracts/src packages/db/src/persona-chat-trace-repository.ts -g '!*.test.ts' -i
rg -n "/test|manual DTO|buildCandidateObservation|snapshotSeeds|pipelineManifest|fixture builder" packages/contracts/src packages/db/src/persona-chat-trace-repository.ts -g '!*.test.ts'
rg -n "fetch\\(|/responses|TEXT_API_KEY|TEXT_BASE_URL|TEXT_ENDPOINT_ID|Authorization|Bearer" packages/contracts/src/chat.ts packages/db/src/persona-chat-trace-repository.ts -g '!*.test.ts' -i
rg -n "INSERT INTO|UPDATE |DELETE FROM|persona_documents|persona_heads|profile_build|source_documents|canonical_conversation_messages|persona_profile_blocks|persona_version_commits" packages/db/src/persona-chat-trace-repository.ts -i
rg -n "archived_core|docs/core_archived|arc_v|frontend_v1|legacy" docs/persona_memory_v10 specs/017-persona-chat-trace-persistence packages/contracts packages/db -g '!docs/logs/task_summary/017-persona-chat-trace-persistence.md'
```

## Test Results

- `pnpm contracts:check`: pass, 1 test file and 6 tests.
- `pnpm db:check`: pass, 6 test files and 22 tests.
- `pnpm typecheck`: pass.
- `pnpm test`: pass, 14 test files and 69 tests.
- `pnpm lint`: pass after removing an unused repository helper type.
- `git diff --check`: pass.

## Scan Interpretation

- TODO/FIXME/stub/placeholder/mock/fake/dummy scan: no matches in touched implementation files.
- `/test` / manual DTO / fixture-builder scan: no matches in touched implementation files.
- Provider transport scan: no matches in Task 17 contracts or DB repository files.
- Chat write scan: expected writes only to `persona_agents`, `persona_chat_sessions`, `persona_chat_messages`, `persona_chat_tool_calls`, and `persona_chat_traces`; expected read-only commit-scope validation against `persona_version_commits`.
- Forbidden profile/source write scan: no writes to `persona_documents`, `persona_heads`, profile build tables, source tables, canonical messages, or profile blocks.
- Architecture migration source-reference scan: no stale archive/core references found for this Task 17 boundary.

## Unresolved Blockers / Follow-Up

1. Task 18 must implement user-confirmed agent chat transcript import.
2. Existing unrelated tracked edits in `.specify/memory/constitution.md`, `AGENTS.md`, and `docs/reference/README.md` were left untouched by Task 17.
