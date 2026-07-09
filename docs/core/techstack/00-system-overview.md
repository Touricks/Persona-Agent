# Architecture 00: System Overview

Status: current (audited 2026-07-06) — target architecture for PersonaMemory v10

## 1. Purpose

This document converts PRD v10 into implementation boundaries. It intentionally separates product modules from internal workflow objects so Codex does not implement user-facing pipeline pages for every internal stage.

## 2. Technical stack baseline

PersonaMemory v10 uses a TypeScript-first stack with separate web, API, and worker processes.

| Layer | Selected stack | Boundary |
|---|---|---|
| Web | Next.js App Router + React + MUI | User interface, BFF-lite, chat UI, Trace Console rendering. |
| Product API | Fastify + Zod + OpenAPI export | Product routes, auth/session guards, request parsing, response mapping. |
| Worker | BullMQ + Redis + Pino | Long-running import/profile-build/chat-import workflows. |
| DB | PostgreSQL + Drizzle ORM + Drizzle Kit | Durable product truth, migrations, repositories, transactions. |
| Object storage | MinIO-compatible S3 via `ArtifactStore`; local adapter for dev | Raw/normalized artifacts and large trace payloads; DB metadata remains authoritative. |
| Validation | Zod | DTO/API/queue/provider/tool parser authority. |
| Agent runtime | LangChain DeepAgent / Deep Agents JS | Toolcall orchestration only; never product truth. |
| Observability | Pino + OpenTelemetry; LangSmith optional | Logs/traces/metrics only. |
| Tests | Vitest + Playwright + contract/integration tests | Release gates for DTO, DB, queue, toolcall, restore, and trace behavior. |


## 3. Product truth hierarchy

```text
User-facing truth
  Persona Agent Card
  PersonaDocument
  Persona Version History
  Persona Chat Session

Durable product truth
  Postgres rows and JSONB read models
  PersonaVersionCommit
  PersonaDocument
  PersonaHead
  ChatTrace and tool call traces

Runtime transport / optimization
  Redis/BullMQ queues
  short-lived caches
  DeepAgent run state

Developer-only artifacts
  .persona/traces/ local trace artifacts
  .persona/documents/ local test/template documents
```

Only the durable product truth layer can survive as product memory.

## 4. Main components

| Component | Owns | Must not own |
|---|---|---|
| `apps/web` | Workspace UI, import UI, role registry, profile review, version history, Persona Chat, Trace Console. | Manual DTO builders, DB row synthesis, provider prompts. |
| `apps/api` | HTTP routes, auth, request contracts, orchestration services, repository calls. | Raw SQL business logic, hidden prompt/schema truth, direct Redis writes outside task client. |
| `apps/worker` | Long-running import/profile build/chat import jobs, BullMQ worker handlers. | Product truth outside repositories, non-idempotent side effects. |
| `packages/contracts` | DTO schemas, IDs, enums, API envelopes, queue payload schemas. | Prompt copy, provider calls, DB access. |
| `packages/persona-core` | Role policies, profile merge policy, version hash policy, status decision policy, block formatting. | Provider transport, route handlers, database connections. |
| `packages/ai` | Prompt templates, provider JSON schemas, tool schema metadata, policy versions, shared provider transport client. | Runtime Zod parser authority, DB, API routes. |
| `packages/deepagent-runtime` | DeepAgent composition, tool binding, toolcall trace adapter. | Product truth, direct DB mutation outside approved tools. |
| `packages/db` | Drizzle/Postgres schema, migrations, repositories, transactions. | Provider prompt copy, UI state. |
| Redis/BullMQ | Queue runtime, attempts, backoff, short-lived events and caches. | Accepted profile memory, version head, answer truth. |
| Local trace/workspace packages | Developer inspectability. | Product import, purge, export, evidence truth. |

## 5. Product-level lifecycle

```text
Workspace
-> Source Import(s)
-> Per-source Speaker Binding
-> Workspace Role Registry
-> Role Classification
-> Persona Agent Card(s)
-> Profile Build Workflow
-> PersonaDocument Version
-> PersonaHead
-> Persona Chat
-> Optional Agent Chat Import
```

## 6. Technical lifecycle

```text
SourceDocument
-> CanonicalConversationMessage
-> SourceSpeaker
-> SpeakerRoleBinding
-> WorkspaceRole + RoleProfileClass
-> ProfileBuildRun
-> workflow toolcalls
-> CandidateObservation / ProfilePatchSignal
-> Verification and merge
-> PersonaVersionCommit
-> PersonaDocument
-> PersonaHead
-> ProfileBlock read tools
-> ReplyStatusDecision toolcall
-> PersonaChatTrace
```

## 7. Internal evidence boundary

Evidence-first is kept as a technical mechanism but is no longer the product story.

Internal evidence objects may include:

- chunk/window records for local extraction context;
- provider traces;
- candidate observations;
- validated quote/evidence references when source retention allows;
- observation records and evidence indexes when useful for merge/debug.

They must not be exposed as user tasks. The user-facing task is Profile Build.

## 8. DeepAgent positioning

DeepAgent is allowed in two places:

1. **Persona Chat P0 runtime**: orchestrates role resolution, profile block retrieval, reply-status toolcall, final response, and trace.
2. **Workflow tool orchestration**: may enqueue/poll/summarize long-running profile build steps, but cannot directly write profile memory as a free model action.

DeepAgent is not:

- source of truth for PersonaDocument;
- source of truth for PersonaHead;
- prompt/schema authority;
- autonomous memory updater;
- permission to bypass repository transactions.

## 9. Status values as tool state

Any status that branches model behavior must be tool or service output. In v10 the key example is `PersonaReplyStatus`.

```text
profile tools return context
-> assess_persona_reply_status tool returns locked status
-> final response generation sees locked status
-> backend saves status in chat trace
```

The final response model must not self-assign or change `PersonaReplyStatus`.

## 10. Persistence ownership summary

| Data family | Durable owner |
|---|---|
| Workspace, roles, source metadata | Postgres |
| Raw source text | Postgres/object store only until retention policy discards or retains it |
| Canonical conversation messages | Postgres/object store during build; may be discarded after merge by policy |
| Profile build runs and traces | Postgres + optional local trace copy |
| Persona versions | Postgres |
| PersonaDocuments | Postgres |
| PersonaHead | Postgres |
| Chat sessions and messages | Postgres |
| DeepAgent tool call trace | Postgres |
| Queue/outbox | Postgres for durable handoff; Redis/BullMQ for runtime delivery |

## 11. Required architecture documents

- DTOs: `01-contracts-dto.md`
- Postgres: `02-persistence-postgres.md`
- Redis and workers: `03-redis-worker-runtime.md`
- DeepAgent tool calls: `04-deepagent-toolcall-runtime.md`
- Profile build workflow: `05-profile-build-workflow.md`
- Versioning and retention: `06-versioning-retention-restore.md`
- Trace/local workspace: `07-trace-console-local-workspaces.md`
- Quality gates: `09-testing-quality-gates.md`
- Codex playbook: `10-codex-implementation-playbook.md`
- Technical stack/preflight: `11-technical-stack-and-preflight.md`
