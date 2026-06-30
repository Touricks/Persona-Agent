# Architecture 10: Codex Implementation Playbook

Status: implementation guidance for PersonaMemory v10

## 1. Main rule

Do not give Codex only the product PRD. Each implementation task must include:

1. one narrow PRD section;
2. the matching architecture file;
3. `architecture/11-technical-stack-and-preflight.md` for dependency and runtime checks.

Architecture files own implementation boundaries. Product PRD owns user-visible behavior and stage boundaries.

## 2. Mandatory first action in every Codex thread

Before implementation, Codex must inspect the live repository, install dependencies, start required services, and run baseline checks or report blockers. It must not infer dependencies from old docs.

Use `architecture/11-technical-stack-and-preflight.md` as the preflight contract.

Minimum first actions:

```bash
pwd
git status --short --branch
find . -maxdepth 2 \( -name package.json -o -name pnpm-lock.yaml -o -name pnpm-workspace.yaml -o -name .nvmrc -o -name .node-version \) -print
node -v
pnpm -v
corepack enable
pnpm install --frozen-lockfile
docker compose up -d postgres redis minio || docker compose up -d postgres redis
docker compose ps
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

If any command is unavailable, Codex must inspect `package.json` scripts and use the repository-defined equivalent. Missing provider, database, Redis, or object-store configuration is a blocker for provider/runtime-backed tasks; it is not permission to add fake final-chain behavior.

## 3. Selected stack reminder

Codex must implement against this stack unless a task explicitly updates the stack through an ADR:

```text
Frontend: TypeScript + React + Next.js App Router + MUI
Product API: TypeScript + Fastify + Zod + OpenAPI export
Worker: TypeScript + BullMQ + Redis + Pino + Zod queue payloads
Database: PostgreSQL + Drizzle ORM + Drizzle Kit migrations
Storage: MinIO-compatible S3 through ArtifactStore; LocalArtifactStore for dev
Validation: Zod as runtime parser authority
Agent orchestration: LangChain DeepAgent / Deep Agents JS through controlled tool registry
Observability: Pino + OpenTelemetry; LangSmith optional
Tests: Vitest + Playwright + contract/integration/migration/queue tests
Package manager: pnpm workspace unless live repository proves otherwise
```

## 4. Updated implementation task order

Recommended order for Codex execution:

| Order | Task slice | Read first | Preflight focus | Acceptance focus |
|---:|---|---|---|---|
| 0 | Repository audit and toolchain preflight | `11-technical-stack-and-preflight.md` | Node/pnpm, install, scripts, Docker service names, baseline checks | Written preflight report and blockers. |
| 1 | Monorepo and stack foundation | `00-system-overview.md`, `11-technical-stack-and-preflight.md` | package scripts, tsconfig, lint/test setup | `pnpm typecheck/test/lint`; no parallel libraries. |
| 2 | Contracts and DTOs | `01-contracts-dto.md` | pnpm install, typecheck | Zod schemas, DTO width tests, field ownership docs. |
| 3 | PostgreSQL + Drizzle foundation | `02-persistence-postgres.md` | Postgres up, migration command identified | schema, migrations, comments, indexes, purge behavior, migration parity tests. |
| 4 | ArtifactStore / MinIO-compatible storage | `11-technical-stack-and-preflight.md`, relevant persistence sections | object store/local adapter config | interface, local adapter, S3-compatible adapter, DB metadata ownership. |
| 5 | Redis/BullMQ/outbox foundation | `03-redis-worker-runtime.md` | Redis up, queue scripts identified | typed task client, queue payloads, deterministic job ids, outbox replay, worker idempotency. |
| 6 | Fastify Product API foundation | `00-system-overview.md`, `11-technical-stack-and-preflight.md` | API framework audit | Fastify app, plugins, Zod route parsing, typed errors, OpenAPI export. |
| 7 | Next.js/MUI web shell | `00-system-overview.md` | web scripts identified | workspace shell, role/profile/chat routes, MUI baseline, no manual DTO synthesis. |
| 8 | Workspace, source import, and canonicalization | `05-profile-build-workflow.md`, `02-persistence-postgres.md` | DB + object store + worker if async | source tables, upload artifacts, canonical messages, import quality, trace. |
| 9 | Role Registry and per-source Speaker Binding | `PRD_v10.md` role sections, `01-contracts-dto.md`, `02-persistence-postgres.md` | DB ready | source-level binding, workspace roles, target/context/other policy. |
| 10 | Profile Build workflow skeleton | `05-profile-build-workflow.md`, `03-redis-worker-runtime.md` | Redis/BullMQ up | build run, steps, workflow toolcall skeleton, idempotent retries. |
| 11 | Provider/tool surface registry | `08-prompt-tool-surface-registry.md`, `04-deepagent-toolcall-runtime.md` | provider env check when provider-backed | prompt/tool/schema registry, no mutable external prompt truth. |
| 12 | Extraction as controlled workflow tool | `05-profile-build-workflow.md`, `08-prompt-tool-surface-registry.md` | provider health or documented blocker | narrow LLM-facing output, provider trace, no direct profile writes. |
| 13 | Profile merge and PersonaDocument version save | `01-contracts-dto.md`, `02-persistence-postgres.md`, `06-versioning-retention-restore.md` | DB transaction tests | merge policy, PersonaVersionCommit, PersonaDocument, PersonaHead update. |
| 14 | Restore and retention | `06-versioning-retention-restore.md` | DB ready | restore moves head pointer, HeadMoveAudit, no restore commit, source discard behavior. |
| 15 | Persona Chat profile read tools | `04-deepagent-toolcall-runtime.md`, `08-prompt-tool-surface-registry.md` | DeepAgent/tool registry ready | string ProfileBlock tools, no raw PersonaDocument JSON. |
| 16 | Reply-status toolcall enforcement | `01-contracts-dto.md`, `04-deepagent-toolcall-runtime.md` | DeepAgent tests | `assess_persona_reply_status` before final reply; final model cannot overwrite status. |
| 17 | Persona Chat trace persistence | `02-persistence-postgres.md`, `04-deepagent-toolcall-runtime.md` | DB ready | chat sessions, messages, tool calls, used profile sections, status. |
| 18 | Agent chat transcript import | `05-profile-build-workflow.md` | worker + DB ready | updates only user-owned profile or user-owned RelationshipMemory. |
| 19 | Trace Console read-only UI/API | `07-trace-console-local-workspaces.md` | DB + web/api ready | read-only data-backed views, no `/test`, no manual DTO builder. |
| 20 | Quality gates and release scans | `09-testing-quality-gates.md`, `11-technical-stack-and-preflight.md` | all dependencies | typecheck, tests, lint, migration parity, queue idempotency, grep scans. |
| 21 | Docs/ADR synchronization | all touched docs | none beyond baseline | README/MANIFEST/checklist/ADR updated for changed boundaries. |

Do not skip order 0. Do not implement agent runtime before contracts, persistence, queue, and tool surface boundaries are in place.

## 5. Initial project prompt for Codex

Use this prompt once at the beginning of a new implementation thread.

```text
You are implementing PersonaMemory v10 from the repository checkout.

Product intent:
- PersonaMemory builds Persona Agents from target roles in user-uploaded conversations.
- Current version tests stable profile extraction and profile-grounded Persona Chat.

Technology stack:
- TypeScript full stack.
- Web: Next.js App Router + React + MUI.
- Product API: Fastify + Zod + OpenAPI export.
- Worker: BullMQ + Redis + Pino + typed Zod queue payloads.
- DB: PostgreSQL + Drizzle ORM + Drizzle Kit migrations.
- Storage: MinIO-compatible S3 through ArtifactStore, with LocalArtifactStore for dev.
- Validation: Zod is parser authority for DTOs, API, queue payloads, provider output, and tool calls.
- Orchestration: LangChain DeepAgent / Deep Agents JS can orchestrate approved tools but never owns product truth.

Before coding:
1. Inspect package manager, Node version, workspace layout, package scripts, and existing API framework.
2. Run dependency install using the repository package manager, preferably `corepack enable && pnpm install --frozen-lockfile`.
3. Start required Docker services for the slice: Postgres, Redis, and MinIO/object-store if needed.
4. Confirm required environment keys are present without printing secret values.
5. Run baseline checks or explain blockers: `pnpm typecheck`, `pnpm test`, `pnpm lint`, `git diff --check`.

Hard boundaries:
- All LLM-facing DTOs must have <= 3 model-authored string fields and <= 8 top-level fields.
- Backend ids, role ids, commit ids, lifecycle, validation status, role class, evidence refs, and reply status are not model-authored.
- PersonaReplyStatus must come from `assess_persona_reply_status` toolcall after profile retrieval and before final response generation.
- Final reply model must not self-assign or overwrite reply status.
- Only conversation_profile_merge creates PersonaVersionCommit.
- Restore moves PersonaHead.activeCommitId and writes HeadMovementAudit; it does not create a new commit.
- Redis/BullMQ is runtime transport only; Postgres is product truth.
- Local `.persona/traces/` trace artifacts and `.persona/documents/` test/template documents are debug artifacts, not product truth.

For each task:
- Read exactly the relevant PRD section and matching architecture file.
- Keep the task narrow.
- Update DTO, DB, Redis/worker, prompt/tool, and tests docs together when the slice touches them.
- End by reporting files changed, commands run, test results, and unresolved blockers.
```


## 6. Per-task template

```text
Task: <one narrow implementation task>

Read first:
- product/PRD_v10.md <section>
- architecture/<specific-file>.md <section>
- architecture/11-technical-stack-and-preflight.md <relevant preflight section>

Preflight required for this task:
- <dependency install / docker / db / redis / provider / object store / baseline checks>

Implement:
- <file paths or package names>

Do not implement:
- <explicit exclusions>

Acceptance:
- <unit tests>
- <contract/integration tests>
- <grep scans>
- <manual sanity check>
```


## 7. Anti-drift prompts

### 7.1 DTO task

```text
Do not expose backend-owned rows as provider output schemas.
Do not let the model output workspaceId, roleId, commitId, EvidenceRefId, lifecycle, validationStatus, PersonaReplyStatus, or RoleProfileClass.
Add ownership docs for every backend-owned DTO.
```

### 7.2 Persistence task

```text
Postgres is durable truth.
Use PostgreSQL + Drizzle ORM + Drizzle Kit migrations.
Do not create persona_snapshots as product API dependency.
Do not create answer_evidence_gaps for P0.
Create comments and indexes for workspace-scoped tables.
Ensure workspace purge coverage.
```

### 7.3 API task

```text
Use Fastify for Product API routes.
Parse inputs through Zod contracts.
Do not synthesize backend-owned DTOs from browser-provided fields.
```

### 7.4 Redis/BullMQ task

```text
BullMQ is queue/workflow runtime, not cache.
Redis is not product truth.
Use typed task client and deterministic job ids.
Outbox rows in Postgres are the durable handoff.
Workers must be idempotent under at-least-once delivery.
```

### 7.5 Object storage task

```text
Use ArtifactStore interface.
Provide LocalArtifactStore for dev and MinIO/S3-compatible adapter for object storage.
Store authoritative metadata in Postgres.
Do not let object existence become product truth without DB metadata.
```

### 7.6 DeepAgent task

```text
Persona Chat must use profile read tools and assess_persona_reply_status before final generation.
Final output schema must not include replyStatus.
Record every tool call in persona_chat_tool_calls.
Do not pass raw PersonaDocument JSON to the model.
DeepAgent may orchestrate tools but cannot write product memory outside approved workflow tools.
```

### 7.7 Versioning task

```text
Only conversation_profile_merge creates PersonaVersionCommit.
Restore is head pointer movement + HeadMovementAudit only.
No-change run writes trace/report only.
```

### 7.8 Trace Console task

```text
Trace Console is read-only and data-backed.
Do not implement /test route or manual DTO builder.
Contract rejection and fixture reports belong to tests/CLI/CI.
```

## 8. PR review checklist

| Check | Pass criteria |
|---|---|
| Tech stack | Uses Next.js/MUI, Fastify, PostgreSQL/Drizzle, Redis/BullMQ, Pino, Zod, ArtifactStore, DeepAgent as selected. |
| Preflight | Dependency install, runtime services, env presence, and baseline checks were run or blockers were reported. |
| Product alignment | Implementation supports Persona Agent product, not standalone evidence workbench. |
| DTO width | LLM-facing DTOs pass width gate. |
| Field ownership | Backend-owned DTOs have ownership. |
| Persistence | New product state has Postgres table, Drizzle migration, comments, indexes, and purge behavior. |
| Redis | New Redis key/queue has source of truth, TTL/retry/idempotency. |
| Object storage | New artifacts go through ArtifactStore with Postgres metadata. |
| Tool surface | New prompt/tool/schema registered centrally. |
| Status tool | Chat response has status toolcall before final response. |
| Version semantics | Restore/no-change behavior matches v10. |
| Trace | Trace Console can inspect without mutation. |
| Tests | Relevant unit/contract/integration/e2e tests added or updated. |

## 9. Common mistakes to reject

- Starting implementation before dependency install and Docker/runtime checks.
- Building an `/answer` workbench with `direct/applied/bounded/no_answer`.
- Passing entire PersonaDocument JSON to DeepAgent.
- Letting LLM output `replyStatus` and answer in the same final DTO.
- Reintroducing `PersonaSnapshot` as public API.
- Creating `restore` commit.
- Creating no-change commit.
- Treating context role as owning profile.
- Updating target profile from Persona Agent generated messages.
- Using Redis cache as active head truth.
- Adding `/test` page for manual DTO construction.
- Adding a second ORM, validation library, logger, or queue runtime without ADR.
