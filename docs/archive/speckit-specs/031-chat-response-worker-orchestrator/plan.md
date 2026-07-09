# Implementation Plan: Persona Chat Response Worker Orchestrator

**Branch**: `0630_v10_s2` | **Date**: 2026-07-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/031-chat-response-worker-orchestrator/spec.md`

## Summary

Implement Phase 2 of the Persona Chat module: start the `chat-response` worker and add a production `PersonaChatOrchestrator` that turns a queued user message into exactly one durable `persona_agent` reply. The chain loads persisted session/message state, retrieves profile blocks through registered read tools, locks reply status through `assess_persona_reply_status`, calls the `persona.reply.generate.v1` provider surface, validates status-free final output, and persists chat messages/tool calls/traces without mutating profile memory.

## Technical Context

**Language/Version**: TypeScript 6.0.3 on Node.js >=22 <26

**Primary Dependencies**: Fastify runtime already produces chat outbox jobs; BullMQ worker runtime; Zod contracts in `packages/contracts`; Postgres repositories in `packages/db`; provider/tool registry in `packages/provider-surface`; read/status helpers in `packages/deepagent-runtime`; Responses API via `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY`.

**Storage**: PostgreSQL tables for `persona_chat_sessions`, `persona_chat_messages`, `persona_chat_tool_calls`, `persona_chat_traces`, `queue_outbox`, and `worker_runs`; Redis/BullMQ is runtime transport only.

**Testing**: Vitest, package check scripts, `pnpm typecheck`, `pnpm test`, `pnpm lint`, `git diff --check`, provider readiness with `pnpm local:provider:check`.

**Target Platform**: Local developer/runtime services for PersonaMemory v10, with production-equivalent API/worker boundaries.

**Project Type**: TypeScript monorepo with `apps/worker`, `apps/api`, `apps/web`, and shared `packages/*`.

**Performance Goals**: One queued chat reply per user message should complete in one worker attempt under normal provider latency; duplicate delivery should return existing durable result without extra provider calls.

**Constraints**:

- No production mocks/static JSON/in-memory fallback.
- Provider keys and raw request payload secrets must not be logged.
- Ordinary Persona Chat must not write PersonaDocument, PersonaHead, profile build, source, or persona version rows.
- Final provider output must not include reply status or backend ids.
- Worker handlers must parse contracts and call services/repositories, not raw SQL.

**Scale/Scope**: Phase 2 only: worker/orchestrator/provider/persistence. Trace Console detail UI is Phase 3; explicit chat transcript import is Phase 4; proactive behavior is out of scope.

## Constitution Check

The project constitution is still a placeholder and defines no enforceable custom gates. Repository-level gates from `AGENTS.md` apply:

- Provider readiness is required before provider-backed implementation.
- `docs/reference/responseAPI_example/POST.md` and JSON-schema examples must guide external model calls.
- Module README files under touched `apps/` and `packages/` must stay current.
- Production runtime must not use mocks or hardcoded final-chain shortcuts.
- Validation requires provider check, drift scans, typecheck, test, lint, and `git diff --check`.

Gate status: PASS, with external provider readiness already identified as mandatory validation.

## Project Structure

### Documentation (this feature)

```text
specs/031-chat-response-worker-orchestrator/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── persona-chat-response-worker.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/worker/
├── src/dev-worker.ts
├── src/chat-response-handler.ts
├── src/persona-chat-reply-provider.ts
├── src/queue-runtime.test.ts
└── README.md

packages/deepagent-runtime/
├── src/index.ts
├── src/persona-chat-orchestrator.test.ts
└── README.md

packages/db/
├── src/persona-chat-trace-repository.ts
├── src/persona-chat-trace-repository.test.ts
└── README.md

packages/contracts/
├── src/chat.ts
├── src/queue.ts
└── README.md

apps/web/
├── src/chat/PersonaChatSessionPage.tsx
├── src/chat/PersonaChatSessionPage.test.tsx
└── README.md
```

**Structure Decision**: Implement orchestration in `packages/deepagent-runtime` so policy/read-tool/status ordering stays reusable and testable. Implement provider transport and BullMQ handler in `apps/worker` because only the worker owns external model execution and queue startup. Keep persistence in `packages/db` repository methods so handlers do not use raw SQL.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| New orchestrator service | Required to coordinate profile read tools, status policy, provider final reply, and durable persistence. | Putting this logic in the worker handler would violate handler rules and make ordering/idempotency harder to test. |
| New provider class for chat reply | Required to call `persona.reply.generate.v1` with the same Responses API boundary as profile extraction. | Reusing extraction provider directly would couple different surfaces and parser/error names. |
