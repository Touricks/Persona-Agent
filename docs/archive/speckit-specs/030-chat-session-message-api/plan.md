# Implementation Plan: Persona Chat Session Detail And Message API Skeleton

**Branch**: `030-chat-session-message-api` | **Date**: 2026-07-01 | **Spec**: `specs/030-chat-session-message-api/spec.md`

**Input**: Feature specification from `specs/030-chat-session-message-api/spec.md`

## Summary

Implement Phase 1 of the Persona Chat module: turn session creation into a real chat entry by adding a session detail page, message list, user-message send API, and durable `chat-response` outbox intent. This slice persists user messages and queue intent only; it does not generate Persona Agent replies, call providers, start chat workers, or update profile memory.

## Technical Context

**Language/Version**: TypeScript, Node.js `v25.9.0` observed locally, pnpm workspace with root package manager pinned through `npx -y pnpm@9.15.4`.

**Primary Dependencies**: Next.js App Router, React, MUI, Fastify, Zod, PostgreSQL/pg, existing queue outbox repository pattern, existing Persona Chat repositories.

**Storage**: PostgreSQL owns chat sessions, messages, profile/version read models, and `queue_outbox`. Redis/BullMQ remains runtime delivery only and is not required for Phase 1 correctness.

**Testing**: Vitest via `pnpm test`, TypeScript via `pnpm typecheck`, lint via `pnpm lint`, Next check via `pnpm web:check`, browser smoke per `AGENTS.md`, Postman versioned smoke artifact validation, and `git diff --check`.

**Target Platform**: Local PersonaMemory v10 web/API/worker stack on macOS with Postgres/Redis/MinIO available through repo local runtime.

**Project Type**: TypeScript monorepo web application with Product API, Next web app, DB package, contracts package, and worker queue contracts.

**Performance Goals**: Send-message API remains a single DB transaction and returns after message/outbox persistence without waiting for worker/provider execution.

**Constraints**:

- No provider-backed Persona reply generation, DeepAgent orchestration, `chat-response` worker startup, chat transcript import, proactive messaging, `/test`, or manual DTO builder.
- The browser cannot provide backend ids, sender, reply status, commit ids, toolcall ids, trace ids, or durable message state beyond `messageText`.
- Ordinary chat must not write PersonaDocument, PersonaHead, persona_profile_blocks, profile build tables, source tables, or canonical source rows.
- MUI MCP was requested by repo instructions but not exposed as a callable tool in this session; implementation follows existing MUI component patterns and records the gap.

**Scale/Scope**: One workspace-scoped chat session detail route, one narrow user-message command, read/status queries, same-origin proxies, and a versioned Postman collection copied from `docs/logs/postman/root.json`.

## Constitution Check

The checked-in constitution is still placeholder text, so project-specific constitutional gates cannot be evaluated. Binding repo gates from `AGENTS.md` and PersonaMemory architecture are:

- Provider env and readiness checked before implementation: `npx -y pnpm@9.15.4 local:provider:check` returned HTTP 200 and provider status `completed`.
- PRD v10 Persona Chat section and architecture docs 01/02/03/04/11 were read before design.
- Postgres remains product truth; queue outbox is durable handoff; Redis/BullMQ is runtime only.
- Browser validation and Postman versioned collection updates are required for API-backed UI work.
- Module READMEs and TypeScript leading/function comments must remain current.

**Gate Result**: PASS with MUI MCP availability caveat.

## Project Structure

### Documentation (this feature)

```text
specs/030-chat-session-message-api/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── persona-chat-message-api.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/contracts/
  src/chat.ts
  src/contracts.test.ts
  README.md

packages/db/
  src/persona-chat-trace-repository.ts
  src/schema.ts
  README.md

apps/api/
  src/persona-chat-service.ts
  src/routes/persona-chat.ts
  src/api.test.ts
  README.md

apps/web/
  app/api/workspaces/[workspaceId]/persona-chat/sessions/**
  app/workspaces/[workspaceId]/chat/[sessionId]/page.tsx
  src/chat/**
  README.md

docs/logs/postman/
  version/{YYYYMMDDHHmm}-chat-session-message-api.json
```

**Structure Decision**: Reuse existing package boundaries. Contracts own DTO parsers, DB owns transactions/outbox persistence, API owns route/service validation, web owns same-origin proxies and UI state, and docs own Postman smoke artifacts.

## Complexity Tracking

No constitution violations are introduced.

## Phase 0 Research Output

See `research.md`.

## Phase 1 Design Output

See `data-model.md`, `contracts/persona-chat-message-api.md`, and `quickstart.md`.

## Post-Design Constitution Check

The design preserves:

- no provider-backed behavior in Phase 1;
- no fake Persona Agent messages;
- no long-term memory mutation from ordinary chat;
- no Redis/BullMQ product truth;
- no raw PersonaDocument JSON in the frontend;
- versioned Postman artifacts instead of editing `root.json`.

**Gate Result**: PASS.
