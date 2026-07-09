# Architecture 11: Technical Stack and Implementation Preflight

Status: current (audited 2026-07-06) — target standard for PersonaMemory v10 implementation

## 1. Purpose

This document fixes the P0 technology stack and the preflight checks that every Codex implementation task must run before changing product code.

The goal is to prevent two failure modes:

1. Codex starts implementing from the PRD without knowing which framework, ORM, queue, storage, validation, and agent runtime own each boundary.
2. Codex edits files without confirming dependencies, environment, Docker services, provider availability, migrations, and baseline tests.

## 2. Selected technology stack

| Layer | Selected stack | Required boundary |
|---|---|---|
| Language | TypeScript | All product runtime packages, API, worker, web, contracts, and tests are TypeScript-first. |
| Web | React + Next.js App Router + MUI | Owns user-facing UI, profile review, version history, Persona Chat, and Trace Console. |
| Product API | Fastify + Zod + OpenAPI export | Owns REST/HTTP command/query routes, auth/session guards, request parsing, response mapping, and API errors. |
| BFF-lite | Next.js Route Handlers only when useful for web-local concerns | Must not own import/profile-build/merge/version/chat-import long-running workflows. |
| Worker runtime | BullMQ workers + Redis + typed task client | Owns long-running import, profile build, merge, version save, chat import, and trace jobs. |
| Durable database | PostgreSQL | Durable product truth for workspace, roles, sources, profile versions, PersonaDocuments, heads, chats, traces, outbox, and audits. |
| ORM/migrations | Drizzle ORM + Drizzle Kit | Drizzle schema and migrations must pass parity checks before release. |
| Queue backend | Redis for BullMQ | Runtime delivery, attempts, backoff, events, queue depth, and short-lived operational state only. |
| App cache | Redis cache-aside only after explicit key/TTL/invalidation spec | Never stores accepted memory, active head truth, or unversioned PersonaDocument truth. |
| Object storage | MinIO-compatible S3 through `ArtifactStore`; local filesystem adapter for development | Stores raw upload artifacts, normalized artifacts, and trace/debug large objects when retention policy allows. DB metadata remains authoritative. |
| Validation | Zod | Runtime parser authority for DTOs, API payloads, queue payloads, provider output, and DeepAgent tool inputs/results. |
| Agent orchestration | LangChain DeepAgent / Deep Agents JS through controlled tool registry | Orchestrates profile read tools, reply-status toolcall, final response, and approved workflow tools. It is not product truth. |
| Logging | Pino | Structured JSON logs with correlation ids and redacted errors. |
| Telemetry | OpenTelemetry baseline; LangSmith optional | Observability only; never product truth or replay authority. |
| Tests | Vitest + Playwright + contract/integration/migration/queue tests | Must cover DTO width, API contracts, DB migrations, worker idempotency, DeepAgent toolcall order, and Trace Console read-only behavior. |
| Package manager | pnpm workspace | Codex must inspect lockfile/package manager and run install before implementation. |
| Runtime version | Read from live repository `package.json`, `.nvmrc`, `.node-version`, `volta`, or similar | Do not infer Node.js version from stale docs. If files disagree, stop and create a toolchain ADR before coding. |

## 4. Process topology

```text
apps/web
  Next.js App Router + React + MUI
  Owns UI and BFF-lite only.

apps/api
  Fastify Product API
  Owns auth/session guard, REST routes, request parsing, services, repository calls.

apps/worker
  BullMQ workers
  Owns long-running workflows and controlled workflow tools.

packages/contracts
  Zod DTO schemas, API envelopes, queue payload schemas, tool input/output schemas.

packages/db
  Drizzle schema, migrations, repositories, transactions.

packages/persona-core
  Role policy, profile merge policy, version policy, reply-status policy, block formatting.

packages/ai
  Prompt templates, provider JSON schemas, tool schema metadata, policy versions, shared provider transport client.

packages/deepagent-runtime
  DeepAgent composition, tool binding, status-tool enforcement, toolcall trace adapters.

packages/object-store
  ArtifactStore interface, local adapter, MinIO/S3-compatible adapter.
```

## 5. Mandatory preflight before every Codex task

Codex must not start implementation until the relevant preflight passes or the blocking dependency is documented as a task blocker.

### 5.1 Repository and toolchain inspection

Run or inspect:

```bash
pwd
git status --short --branch
find . -maxdepth 2 \( -name package.json -o -name pnpm-lock.yaml -o -name pnpm-workspace.yaml -o -name .nvmrc -o -name .node-version \) -print
node -v
pnpm -v
```

Rules:

- If package manager files disagree, stop and document the conflict.
- If Node.js version does not satisfy repository engines, stop and document the mismatch.
- If `pnpm` is missing, enable/install through the repository-approved method before coding.

### 5.2 Dependency installation

Preferred command:

```bash
corepack enable
pnpm install --frozen-lockfile
```

Fallback rule:

- If the lockfile is absent, use `pnpm install` only after recording that the project has no frozen dependency baseline.
- Do not switch to npm/yarn unless repository files require it.
- Do not edit generated lockfiles casually; lockfile changes must correspond to explicit dependency decisions.

### 5.3 Environment key confirmation

Inspect `.env.example`, `.env`, `.env.local`, deployment docs, and package scripts without printing secret values.

Minimum expected categories:

```text
DATABASE_URL
REDIS_URL
TEXT_BASE_URL / TEXT_ENDPOINT_ID / TEXT_API_KEY, or the current provider equivalents
S3_ENDPOINT / S3_REGION / S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY, or local ArtifactStore settings
AUTH_SECRET / session secret, when auth is in scope
PERSONA_LOCAL_TRACE_ENABLED / PERSONA_LOCAL_WORKSPACE_DIR, when local trace is in scope
PERSONA_PROJECT_WORKSPACE_DIR, when .persona/documents test/template docs are in scope
```

Rules:

- Print whether each required key is present, never its value.
- Provider-backed implementation must pause when provider health is missing, unauthorized, unhealthy, or unreachable.
- Object-store-backed implementation may use `LocalArtifactStore` in local development only if the task states that storage is not production retention.

### 5.4 Runtime dependency startup

Preferred local command:

```bash
docker compose up -d postgres redis minio
docker compose ps
```

If the compose file uses different service names, inspect it and use the repository-defined names.

Minimum checks:

```text
Postgres is reachable before DB/migration/repository work.
Redis is reachable before BullMQ/worker/task-client work.
MinIO or LocalArtifactStore is reachable/configured before object artifact work.
```

Do not fall back to in-memory queues for final runtime paths.

### 5.5 Database readiness

Before touching persistence or repositories:

```bash
pnpm db:generate   # when present
pnpm db:migrate    # when present
pnpm db:check      # when present
```

If these commands do not exist, the task must either add them or explicitly run the repository's existing migration/check command found in `package.json`.

Required outcome:

- Drizzle schema and migrations are both present for new tables.
- New workspace-scoped tables have comments, indexes, constraints, and purge behavior.
- Migration parity is checked in tests or a documented script.

### 5.6 Provider and DeepAgent readiness

Before provider-backed or DeepAgent-backed work:

```bash
pnpm check:provider   # when present
```

Also run the targeted tests for packages/ai, tool schemas, and parser authority when present.

Rules:

- DeepAgent can orchestrate tools; it cannot bypass Zod parser authority.
- Profile read tools return string `ProfileBlock` values, not raw DB rows or full PersonaDocument JSON.
- `assess_persona_reply_status` must be called after profile retrieval and before final response generation.
- Final response generation must not overwrite the tool-produced status.

### 5.7 Baseline checks before and after implementation

Before a risky task, capture baseline results when practical. After implementation, run:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

Targeted scans:

```bash
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "PersonaSnapshot|EvidenceGap\[\]|direct \| applied \| bounded \| no_answer|/test" apps packages docs -g '*.ts' -g '*.tsx' -g '*.md'
rg -n "new Queue\(|new Worker\(|new QueueEvents\(" apps packages -g '*.ts'
```

Expected interpretation:

- Old terms may appear only in deprecated mapping, migration notes, or explicit rejection tests.
- Direct BullMQ construction should appear only in runtime packages or test fixtures, not feature services.
## 6. Dependency introduction policy

A new dependency is allowed only if the implementation task records:

| Field | Required answer |
|---|---|
| package name | exact package and workspace location |
| owning layer | web, api, worker, contracts, db, object-store, deepagent-runtime, tests |
| why existing stack is insufficient | one sentence |
| runtime impact | server/browser/worker/build-time/test-only |
| security/data handling | whether it sees user conversation, secrets, or profile memory |
| tests | commands that prove integration |

Do not add parallel libraries for a selected stack without an ADR. Examples: a second ORM beside Drizzle, a second validation library beside Zod, a second logger beside Pino.

## 7. Stack-specific implementation acceptance

| Slice | Required acceptance |
|---|---|
| Web / MUI | pages use backend read models; no browser-side manual DTO synthesis; Playwright covers critical form behavior. |
| API / Fastify | routes use Zod parsing; errors are typed/redacted; OpenAPI export is updated when contracts change. |
| DB / Drizzle | schema, migration, table comments, repository methods, transaction tests, purge tests. |
| Redis / BullMQ | typed payload, deterministic job id, outbox row, idempotent worker, retry classification, readiness metrics. |
| Object storage | `ArtifactStore` interface, local + MinIO/S3-compatible adapter, metadata row in Postgres, redaction/retention rules. |
| DeepAgent | profile read tool registry, reply-status toolcall order test, toolcall trace persistence, no raw PersonaDocument JSON in prompt. |
| Contracts / Zod | DTO width test, forbidden fields test, ownership table update. |
| Trace Console | read-only data-backed routes; no `/test`; no manual DTO builder. |
