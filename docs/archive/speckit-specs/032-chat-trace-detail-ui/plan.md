# Implementation Plan: Persona Chat Trace Detail UI And Proxies

**Branch**: `032-chat-trace-detail-ui` | **Date**: 2026-07-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/032-chat-trace-detail-ui/spec.md`

## Summary

Add read-only Trace Console chat detail browser routes and same-origin Next proxies over the existing Fastify Trace Console Product API. The implementation keeps chat generation untouched, uses contract-validated trace read models, links completed chat replies to message-level Trace Console detail, and ensures the trace detail page makes the reply-status-before-final-response invariant visible.

## Technical Context

**Language/Version**: TypeScript on Node.js 25.9.0.

**Primary Dependencies**: Next.js App Router, React, MUI, Fastify Product API, Zod contracts, PostgreSQL read repositories.

**Storage**: Existing PostgreSQL tables: `persona_chat_sessions`, `persona_chat_messages`, `persona_chat_tool_calls`, `persona_chat_traces`, `trace_issues`, `queue_outbox`, and `worker_runs`.

**Testing**: Vitest unit/integration tests through `pnpm test`; Next route proxy tests; browser smoke with Playwright/in-app browser path.

**Target Platform**: Local PersonaMemory v10 web/API/worker runtime.

**Project Type**: Monorepo web + API + packages.

**Performance Goals**: Detail pages read bounded trace data without long-running writes or provider calls.

**Constraints**: Trace Console is read-only, must not expose raw secrets/full PersonaDocument/provider payloads, and must not add write actions or manual DTO builders.

**Scale/Scope**: Workspace-scoped trace details for a single chat session or user message.

## Constitution Check

- Source of truth: uses existing durable Product API and DB read models.
- External provider gate: not applicable to this phase because no provider-backed work is added; manual smoke reuses existing Phase 2 chat traces.
- Module README discipline: update `apps/web/README.md`, and update `packages/db/README.md` if the read-model query changes.
- Browser testing policy: required because web routes and click navigation are changed.
- Postman policy: create a versioned collection copied from `root.json` if API/proxy route smoke cases are added.
- No mock final-chain gate: no production mock/static data or frontend-only trace truth.

## Project Structure

### Documentation

```text
specs/032-chat-trace-detail-ui/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/persona-chat-trace-detail.md
└── tasks.md
```

### Source Code

```text
apps/web/app/api/workspaces/[workspaceId]/trace/
├── route.ts
└── chat/[sessionId]/
    ├── route.ts
    └── [userMessageId]/route.ts

apps/web/app/workspaces/[workspaceId]/trace/
├── page.tsx
└── chat/[sessionId]/
    ├── page.tsx
    └── [userMessageId]/page.tsx

apps/web/src/trace/
├── trace-console-client.ts
├── TraceConsoleWorkspaceView.tsx
├── TraceConsoleChatDetailView.tsx
└── *.test.tsx

apps/web/src/chat/
├── PersonaChatSessionPage.tsx
└── PersonaChatSessionPage.test.tsx

packages/db/src/
├── trace-console-repository.ts
└── trace-console-repository.test.ts
```

**Structure Decision**: Keep Fastify API contracts stable and implement same-origin web proxies plus web detail routes. If message-level read precision is insufficient, tighten the existing read-only repository query without changing generation behavior.

## Complexity Tracking

No constitution violations are expected.
