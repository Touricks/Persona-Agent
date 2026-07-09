# Tasks: Agent Chat Transcript Import

**Input**: Design documents from `specs/018-agent-chat-transcript-import/`

## Phase 1: Setup

- [x] T001 Create `specs/018-agent-chat-transcript-import/spec.md`
- [x] T002 Create `specs/018-agent-chat-transcript-import/plan.md`
- [x] T003 Create `specs/018-agent-chat-transcript-import/data-model.md`
- [x] T004 Confirm Task 18 is provider-free DB/queue orchestration work

## Phase 2: Contracts

- [x] T005 Add chat transcript import request/result schemas in `packages/contracts/src/chat.ts`
- [x] T006 Extend queue payload schema with owner-role and profile-build metadata
- [x] T007 Add contract parser tests

## Phase 3: Persistence and Worker/API

- [x] T008 Add `AgentChatTranscriptImportRepository` in `packages/db/src`
- [x] T009 Add repository tests for successful import and simulated-target rejection
- [x] T010 Add API service and route for explicit chat transcript import
- [x] T011 Add worker handler for `import_agent_chat_transcript`
- [x] T012 Add API and worker tests

## Phase 4: Docs and Validation

- [x] T013 Update touched READMEs and package metadata
- [x] T014 Add task summary at `docs/logs/task_summary/018-agent-chat-transcript-import.md`
- [x] T015 Run marker, provider, forbidden-write, `/test`, and manual DTO scans
- [x] T016 Run `pnpm contracts:check`, `pnpm db:check`, `pnpm api:check`, `pnpm worker:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
