# Implementation Plan: Persona Chat Transcript Import Runtime And UI

**Branch**: `033-chat-transcript-import-runtime-ui` | **Date**: 2026-07-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/033-chat-transcript-import-runtime-ui/spec.md`

## Summary

Wire the existing explicit Agent Chat transcript import Product API into the real runtime server and expose it as a deliberate chat-session page action. The implementation reuses the existing Task 18 contracts, repository, service, and worker handler, adds idempotent duplicate-session behavior where needed, forwards the route through a same-origin Next proxy, and keeps ordinary Persona Chat reply generation from mutating long-term memory.

## Technical Context

**Language/Version**: TypeScript on Node.js 25.9.0.

**Primary Dependencies**: Fastify Product API, Next.js App Router, React, MUI, Zod contracts, PostgreSQL repositories, existing BullMQ/outbox worker runtime.

**Storage**: Existing PostgreSQL tables: `persona_chat_sessions`, `persona_chat_messages`, `source_documents`, `source_speakers`, `canonical_conversation_messages`, `speaker_role_bindings`, `profile_build_runs`, `profile_build_steps`, `queue_outbox`, and long-term memory tables used only for negative assertions.

**Testing**: Vitest unit/integration tests through `pnpm test`; API app injection tests; web client/component tests; browser smoke with local runtime.

**Target Platform**: Local PersonaMemory v10 web/API/worker runtime.

**Project Type**: Monorepo web + API + worker + shared packages.

**Performance Goals**: Import one chat session through bounded transactional DB writes and no provider calls in the request path.

**Constraints**: Import must be explicit, user-triggered, source/profile-build workflow only, no direct PersonaDocument/PersonaHead mutation, no raw source text in Postman collections, no Trace Console write actions.

**Scale/Scope**: Workspace-scoped explicit import for a single Persona Chat session.

## Constitution Check

- Source of truth: uses existing Product API, Postgres repositories, and durable profile-build outbox state.
- External provider gate: not required for this phase because implementation does not call provider endpoints; it only creates/returns source and queued Profile Build workflow state.
- Module README discipline: update `apps/api`, `apps/web`, and `packages/db` README files if inventory/behavior changes.
- Browser testing policy: required because chat-session UI and Next proxy route are changed.
- Postman policy: create a versioned collection copied from `docs/logs/postman/root.json` for chat transcript import API smoke cases.
- No mock final-chain gate: production implementation must not use frontend-only state, in-memory imports, fake services, or direct PersonaDocument patching.
- MUI docs: MUI MCP discovery is required before UI changes; if unavailable, use existing local MUI patterns and report the gap.

## Project Structure

### Documentation

```text
specs/033-chat-transcript-import-runtime-ui/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/chat-transcript-import-runtime.md
└── tasks.md
```

### Source Code

```text
apps/api/src/
├── runtime-services.ts
├── server.ts
├── app.ts
├── agent-chat-transcript-import-service.ts
├── routes/agent-chat-imports.ts
└── api.test.ts

apps/web/app/api/workspaces/[workspaceId]/chat-transcript-imports/
└── route.ts

apps/web/src/chat/
├── PersonaChatSessionPage.tsx
├── PersonaChatSessionPage.test.tsx
├── persona-chat-client.ts
└── persona-chat-client.test.ts

packages/db/src/
├── agent-chat-transcript-import-repository.ts
└── agent-chat-transcript-import-repository.test.ts

apps/worker/src/
├── agent-chat-transcript-import-handler.ts
└── queue-runtime.test.ts

docs/logs/postman/version/
└── {YYYYMMDDHHmm}-chat-transcript-import-runtime-ui.json
```

**Structure Decision**: Keep the canonical import writer in `packages/db` and the runtime dependency wiring in `apps/api`; add only the same-origin web proxy and chat-session UI action needed for the user-visible flow.

## Complexity Tracking

No constitution violations are expected.
