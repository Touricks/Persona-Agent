# Implementation Plan: Postman, Persona Chat Entry, and Local Model Call Traces

**Branch**: `029-postman-chat-trace-observability` | **Date**: 2026-07-01 | **Spec**: `specs/029-postman-chat-trace-observability/spec.md`

**Input**: Feature specification from `specs/029-postman-chat-trace-observability/spec.md`

## Summary

This slice fixes three developer/user blockers without expanding into full Persona Chat reply generation:

- Persona Chat becomes data-backed enough for users to find target roles with active PersonaDocuments and start durable chat sessions.
- External model calls gain opt-in local JSONL traces under `.persona/traces/model-calls.jsonl` while Postgres provider traces remain the product audit source.
- `docs/logs/postman` gains a Postman collection for the current main backend flow.

The implementation reuses existing Profile Preview availability reads, `PersonaChatTraceRepository.startPersonaChatSession()`, the Responses API provider boundary, and existing Trace Console tables. It does not add new DB tables and does not make local files product truth.

## Technical Context

**Language/Version**: TypeScript 6.0.3, Node.js `>=22 <26` (current preflight: `v25.9.0`), pnpm workspace (current CLI: `11.7.0`, root package manager remains `pnpm@9.15.4`).

**Primary Dependencies**: Next.js 16 App Router, React 19, MUI 9, Fastify 5, Zod 4, PostgreSQL/pg, existing DB repositories, existing Responses API provider boundary.

**Storage**: PostgreSQL remains durable product truth for chat sessions and provider traces. Local JSONL traces are opt-in developer artifacts at `PERSONA_LOCAL_WORKSPACE_DIR/.persona/traces/model-calls.jsonl`.

**Testing**: Vitest for contracts/API/repository/provider-local-trace helpers/web render tests; Next build through `web:check`; provider gate through `pnpm local:provider:check`.

**Target Platform**: Local PersonaMemory v10 web/API/worker stack on macOS and CI-like Node/Postgres/Redis runtime.

**Project Type**: TypeScript monorepo web application with Product API and worker runtime.

**Performance Goals**: Chat session start remains one API transaction. Local JSONL trace append should be best-effort and must not materially add provider latency beyond file append overhead.

**Constraints**:

- No final Persona Chat reply generation, no proactive messages, no chat transcript import UI.
- No new DB tables or migrations unless current repository methods prove insufficient.
- No product reliance on local JSONL traces.
- No external provider mocks in production code; tests may fake only the provider/fetch/file boundary.
- No secrets in local JSONL traces.
- MUI MCP was requested by repo instructions but not exposed as a callable tool in this session; implementation follows existing local MUI patterns.

**Scale/Scope**:

- One workspace-scoped Persona Chat page and session start flow.
- One local model-call JSONL path for profile extraction provider calls.
- One Postman collection plus optional environment/helper README under `docs/logs/postman`.

## Constitution Check

The checked-in constitution is still placeholder text, so no project-specific constitutional gates can be evaluated from it. Repo-specific gates from `AGENTS.md` and PersonaMemory architecture are binding:

- Provider gate already passed with `pnpm local:provider:check` returning HTTP 200 and provider status `completed`.
- `docs/reference/responseAPI_example` was read before provider/API-call behavior changes.
- `docs/persona_memory_v10/architecture/04`, `07`, `08`, and PRD section 8 were read for Persona Chat and trace boundaries.
- Module READMEs must be updated for edited `apps/` and `packages/` modules.
- TypeScript files added or edited under `apps/` and `packages/` must keep file-level and function-level comments.

**Gate Result**: PASS with the MUI MCP availability caveat above.

## Project Structure

### Documentation (this feature)

```text
specs/029-postman-chat-trace-observability/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── persona-chat-session-api.md
│   ├── local-model-call-trace-jsonl.md
│   └── postman-main-flow.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/api/
├── src/app.ts
├── src/runtime-services.ts
├── src/persona-chat-service.ts
├── src/routes/persona-chat.ts
├── src/api.test.ts
└── README.md

apps/web/
├── app/api/workspaces/[workspaceId]/persona-chat/sessions/route.ts
├── app/workspaces/[workspaceId]/chat/page.tsx
├── src/chat/
│   ├── PersonaChatPage.tsx
│   ├── persona-chat-client.ts
│   └── *.test.tsx? / *.test.ts
├── src/workspaces/WorkspaceModulePages.tsx
└── README.md

apps/worker/
├── src/profile-extraction-provider.ts
├── src/local-model-call-trace.ts
├── src/queue-runtime.test.ts or focused trace tests
└── README.md

packages/contracts/
├── src/chat.ts
├── src/contracts.test.ts
└── README.md

docs/logs/postman/
├── persona-memory-main-flow.postman_collection.json
└── README.md
```

**Structure Decision**: Use existing web/API/worker/contracts boundaries. The API owns chat session commands, web owns discover/start UX and same-origin proxying, worker/provider owns external model call logging, contracts own DTO parsers, and docs own Postman artifacts.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Local JSONL provider trace artifact | Developer needs raw provider request/response for debugging while Trace Console stays redacted | Storing full prompts in Postgres would violate the current product trace redaction boundary |
| New Persona Chat API route | Existing repository can create sessions, but no Product API route exposes it to web | Starting sessions from browser-only state would violate durable product truth requirements |

## Phase 0 Research Output

See `research.md`.

## Phase 1 Design Output

See `data-model.md`, `contracts/`, and `quickstart.md`.

## Post-Design Constitution Check

The design preserves:

- Postgres as product truth for chat sessions and traces.
- Local files as opt-in developer artifacts only.
- Provider output as non-product truth unless later parsed and verified through existing workflow.
- No manual DTO builders or `/test` routes.
- No final Persona Chat generation before the required profile-read and reply-status runtime is implemented in a later slice.

**Gate Result**: PASS.
