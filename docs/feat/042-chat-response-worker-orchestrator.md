---
type: feat
scope: chat
layers: [worker,infra]
status: completed
date: 2026-07-01
---

# Task 042 Summary: Persona Chat Response Worker Orchestrator

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07011800-chatmodule/s2.md` and `specs/031-chat-response-worker-orchestrator` Phase 2.

This task adds the provider-backed `chat-response` worker path for existing durable user messages. It does not implement Trace Console chat detail UI, chat transcript import runtime/UI, proactive messages, Profile Build changes, PersonaDocument writes, PersonaHead moves, or profile memory updates from ordinary chat.

## Provider Gate

- Read `docs/reference/responseAPI_example/POST.md` and `docs/reference/responseAPI_example/json_schema/post.md` before provider-backed work.
- Verified `.env.local` has `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` present without printing secrets.
- `npx -y pnpm@9.15.4 local:provider:check`: pass, provider returned HTTP 200 and a completed response.

## Queue And Worker Decision

Used a dedicated `chat-response` worker queue, matching the existing queue contract and outbox route from Phase 1. The dev worker now starts `profile-build`, `chat-transcript-import`, `chat-response`, and the outbox publisher loop.

The worker parses `generate_persona_chat_reply` payloads through contracts, delegates to `PersonaChatOrchestrator`, records worker runtime state through the existing worker runtime, and classifies provider, validation, invariant, and dependency failures without falling back to mocks or in-memory state.

## Orchestrator Behavior

- Loads session detail and the persisted user message.
- Resolves the target active commit from the session/default commit path.
- Calls profile read tools before answer generation.
- Calls backend-owned `assess_persona_reply_status` after retrieval and before final generation.
- Calls the provider prompt `persona.reply.generate.v1`.
- Validates final output against contracts and rejects direct impersonation claims.
- Persists one durable `persona_agent` message, profile read tool calls, reply-status tool call, final provider tool call, and one chat trace.
- Uses durable idempotency around `chat:{sessionId}:{userMessageId}` semantics so duplicate delivery does not create duplicate replies.

## Provider Surface

`ResponsesPersonaChatReplyProvider` uses the existing provider registry prompt and schema:

- surface: `persona.reply.generate.v1`
- prompt: `prompt.persona.reply.generate.v1`
- schema: `schema.persona.reply.generate.output.v1`

The provider request does not let model output author `replyStatus` or backend ids. Optional local model-call tracing redacts authorization and records only request/response metadata plus the provider result body already governed by local trace policy.

## Repository Changes

- `PersonaChatTraceRepository.recordPersonaChatReplyForUserMessage()` persists worker replies for an existing user message inside one transaction.
- The method validates session scope, locks the user message, enforces the stored reply status, inserts tool calls, inserts the trace, inserts the persona-agent message, and touches the session.
- `PersonaChatReadRepository` now includes profile block ids in string tool outputs so traces can cite concrete profile blocks instead of only free text summaries.

No ordinary chat path writes PersonaDocuments, PersonaVersionCommits, PersonaHeads, Profile Build runs, source documents, or canonical source messages.

## Postman

Created `docs/logs/postman/version/202607011911-chat-response-worker.json` by copying `docs/logs/postman/root.json`.

Added smoke cases for sending a chat message, polling response status, and listing messages after worker completion. The collection uses generic variables such as `baseUrl`, `workspaceId`, `chatSessionId`, `userMessageId`, `personaMessageId`, and `chatTraceId`; it does not contain provider keys, bearer tokens, DB URLs, Redis URLs, or raw source text.

## Validation

- `npx -y pnpm@9.15.4 test -- apps/worker/src/persona-chat-reply-provider.test.ts`: pass, 3 tests.
- `npx -y pnpm@9.15.4 test -- packages/db/src/persona-chat-trace-repository.test.ts`: pass, 8 tests.
- `npx -y pnpm@9.15.4 test -- packages/deepagent-runtime/src/persona-chat-orchestrator.test.ts packages/deepagent-runtime/src/profile-read-tools.test.ts packages/deepagent-runtime/src/reply-status-enforcement.test.ts`: pass, 11 tests.
- `npx -y pnpm@9.15.4 test -- apps/worker/src/queue-runtime.test.ts`: pass, 18 tests.
- `npx -y pnpm@9.15.4 test -- apps/web/src/chat/PersonaChatSessionPage.test.tsx apps/web/src/chat/persona-chat-client.test.ts`: pass, 10 tests.
- `npx -y pnpm@9.15.4 typecheck`: pass.
- `npx -y pnpm@9.15.4 test`: pass, 37 files and 235 tests.
- `npx -y pnpm@9.15.4 lint`: pass.
- `git diff --check`: pass.
- Postman JSON parse for `docs/logs/postman/version/202607011911-chat-response-worker.json`: pass.

## Runtime Smoke

- `npx -y pnpm@9.15.4 local:test:restart`: pass. Worker readiness showed `chat-response:w1/a0/d0/f0/c0`, and the worker log listed `chat-response` as a started queue.
- Product API smoke created session `chat_session_9f79ffc6-3b36-4751-b069-17ac513a9fa0`, sent user message `chat_message_75220b21-29b5-4328-8f6d-e6abb5f18f98`, and observed worker-created persona message `chat_message_e612ec1f-ac19-424d-8d4f-5e3bbd7a1b73` plus trace `chat_trace_256af053-2066-49e7-a178-f0fda985879c`.
- Playwright browser smoke opened `/workspaces/workspace_821f9c1b-ea59-4b64-97ac-0559b045518e/chat/chat_session_9f79ffc6-3b36-4751-b069-17ac513a9fa0` and verified the UI rendered the user message, `Persona Agent reply completed`, the persona reply, and `insufficient_profile`.
- Browser console showed only the existing `favicon.ico` 404 and Next dev/HMR logs; no chat route or worker error appeared.

## Drift Scan

- `TODO|FIXME|stub|placeholder|mock|fake|dummy` over touched implementation files found no production mock/fake/stub drift.
- Acceptable matches were test names/mocks and the MUI chat composer `placeholder` prop.
- Provider secret scan found only the provider HTTP `Authorization` header construction in code; no secret value is logged or persisted.
- Forbidden profile-write scan found no chat worker/orchestrator writes to PersonaDocuments, PersonaHeads, version commits, Profile Build runs, source documents, or canonical source messages.

## Remaining Gaps

- Trace Console chat detail UI is still Phase 3.
- Chat transcript import runtime/UI remains Phase 4.
- Failed worker jobs are classified in worker runtime, but the current chat session UI mainly exposes success/pending status from chat traces; richer failed-response explanation is deferred to the trace/read detail work.
- Profile retrieval is deterministic and conservative; it does not synthesize new long-term memory from ordinary chat.
