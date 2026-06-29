# apps/api

Status: v8 Phase 0 DB import, queue producer, provider audit, persona commit runtime, local trace hooks, and project workspace diagnostics
Owner: Backend/Contracts/Data
Last Updated: 2026-06-28

## Purpose

Hono API surface for Persona Agent. Current behavior includes health and ready
checks, restart-context reporting, provider environment inspection, redacted
provider readiness diagnostics, Redis queue readiness inspection, request
logging, shared error/validation helpers, v8 route registry, DB-backed source
import, typed BullMQ task enqueueing, person creation, speaker binding,
analysis lens creation,
correction-to-canonical message conversion, evidence-window build,
provider-output parsing, provider trace persistence/list audit, observation validation routes, Postgres-backed persona
commit/document/restore routes, repository-resolved persona answer routes,
data-backed workbench readiness/evidence-trace/commit-run boundary routes, and
workspace audit metadata. When enabled through local trace env, source import
and persona answer provider calls also write developer-only `.persona/` trace
artifacts without replacing DB-backed audit state. The API also resolves the
local `.person/` project workspace and reports readiness diagnostics without
treating debug files as formal product evidence.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines API package scripts, including `dev:local`, and workspace dependencies for the typed task producer, local trace filesystem artifacts, and project workspace diagnostics. | `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/local-trace`, `@persona-agent/local-workspace`, `@persona-agent/persona-core`, `bullmq` | Root `pnpm dev`, root `pnpm dev:local`, `pnpm typecheck`, service startup |
| `src/app.ts` | Builds the Hono app, CORS policy, health/ready routes, restart context, v8 route registry, source, identity, evidence, persona, answer, audit, and workbench routes; creates shared persona repository dependencies, reports project-workspace readiness in the default ready response, and accepts source-import, persona, and queue-readiness dependency injection for integration tests. | `hono`, local middleware, route modules, `@persona-agent/local-workspace` | `src/server.ts`, tests |
| `src/env.ts` | Reads runtime env, local trace config, project workspace config, and locates root `.env.local` from nested app cwd. | Node `fs`, Node `path`, `@persona-agent/local-trace`, `@persona-agent/local-workspace` | `src/server.ts`, route dependencies, tests |
| `src/index.ts` | Public package entry exporting `createApp`. | `src/app.ts` | Future API imports |
| `src/middleware/errors.ts` | Converts thrown errors into shared API error envelopes. | `hono`, `@persona-agent/contracts` | `src/app.ts` |
| `src/middleware/logging.ts` | Adds request IDs and structured request logs. | `hono`, `@persona-agent/contracts`, local logger | `src/app.ts` |
| `src/middleware/validation.ts` | Parses JSON request bodies with Zod schemas and shared error responses. | `hono`, `zod`, `@persona-agent/contracts` | Future route handlers |
| `src/observability/logger.ts` | Configures the API Pino logger and request log field shape. | `pino` | `src/middleware/logging.ts` |
| `src/provider.ts` | Converts API env into provider health/config objects, provider instances, redacted provider readiness diagnostics, and redacted Redis queue-readiness profiles. | `@persona-agent/ai` | `src/server.ts`, ready routes, provider-backed routes/tests |
| `src/routes/audit.ts` | Exposes workspace audit metadata including mounted route paths, v8 contract surface, runtime guardrails, and persisted persona commit history from PersonaRepository. | `hono`, `@persona-agent/contracts`, route registry, persona repository dependencies | Web `/test` audit page, contract/E2E tests |
| `src/routes/evidence-windows.ts` | Builds deterministic EvidenceWindow arrays from supplied canonical timeline messages, speaker bindings, and window policy. | `hono`, `@persona-agent/contracts`, `@persona-agent/persona-core`, local validation | Evidence audit page, contract tests |
| `src/routes/identity.ts` | Implements people, speaker binding, analysis lens, and correction canonical-message POST routes using v8 contracts and persona-core identity policy. | `hono`, `@persona-agent/contracts`, `@persona-agent/persona-core`, local validation | Web binding page, contract tests |
| `src/routes/index.ts` | Exposes P0 route registry through `/api/v1/routes` using shared API envelope contracts and marks mounted import, identity, evidence, provider trace, persona commit history, answer, audit, and workbench routes. | `hono`, `@persona-agent/contracts` | `src/app.ts`, tests |
| `src/routes/observations.ts` | Validates CandidateObservation evidence against source quotes/window membership and returns ObservationRecord/EvidenceRef or rejection data. | `hono`, `@persona-agent/contracts`, `@persona-agent/persona-core`, local validation | Evidence audit page, contract tests |
| `src/routes/persona-answers.ts` | Resolves PersonaDocument by explicit personaCommitId or active PersonaHead through PersonaRepository before creating PersonaAnswer and AnswerTrace records; returns no_answer without provider evidence, calls the configured provider for evidence-backed answers, and writes enabled local model-call trace records for answer provider outcomes. | `hono`, `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/local-trace`, `@persona-agent/persona-core`, `@persona-agent/provider-surface`, local provider/env helpers, persona repository dependencies | Web answer page, answer contract tests, local trace integration |
| `src/routes/persona.ts` | Defines persona repository route dependencies, creates default Postgres PersonaRepository dependencies, persists commit/snapshot/document/head changes atomically, lists commit history, reads commit-pinned PersonaDocuments, and creates restore commits from persisted history. | `hono`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/persona-core`, local env/validation | Web persona page, answer/audit routes, contract/integration tests |
| `src/routes/sources.ts` | Implements source import POST route that runs core DB migrations, normalizes Feishu/JSONL input, persists SourceDocument/canonical timeline/import quality/outbox rows through Postgres, reads response data back from persistence, writes enabled local dialogue snapshots, and maps unavailable Postgres to a typed dependency error. | `hono`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/local-trace`, `@persona-agent/persona-core`, local env/validation | Web import page, contract, DB import, and local trace integration tests |
| `src/routes/workbench.ts` | Exposes data-backed workbench readiness, read-only evidence trace, and guarded commit-run routes that reject manual DTO fragments and report missing module prerequisites instead of creating synthetic commits. | `hono`, `@persona-agent/contracts`, persona repository dependencies, local validation, workbench readiness service | Formal web persona profile/answer pages, workbench integration tests |
| `src/routes/window-extractions.ts` | Parses supplied provider output by domain schema, persists provider trace audit records through Postgres, and lists redacted provider trace summaries without raw provider output or secrets. | `hono`, `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/db`, local validation | Evidence audit page, `/test` provider trace table, contract tests |
| `src/services/workbench-readiness.ts` | Builds repository-backed workbench readiness and evidence-trace read models from PersonaHead, PersonaRepositoryCommit, and PersonaDocument state, including blockers and field-governance bindings for formal workbench pages. | `@persona-agent/contracts`, `@persona-agent/db` | `src/routes/workbench.ts`, workbench integration tests |
| `src/server.ts` | Starts the Hono server on configured port and logs provider availability plus local project workspace readiness. | `@hono/node-server`, `@persona-agent/local-workspace`, local app/env/provider | Local API service |
| `src/tasks/bullmq-task-client.ts` | Implements the typed API task producer, validates job payloads, computes deterministic job ids, enqueues real BullMQ jobs, reports dependency-unavailable Redis errors, and closes created queues. | `bullmq`, `@persona-agent/contracts` | API/business services that need background jobs, queue integration tests |
| `src/tasks/index.ts` | Public task-client barrel. | `src/tasks/task-client.ts`, `src/tasks/bullmq-task-client.ts` | Future API route/service imports |
| `src/tasks/task-client.ts` | Defines the behavior-level API task client interface and enqueue result shape. | `@persona-agent/contracts` | BullMQ task client, future API import continuations |
| `tsconfig.json` | TypeScript project configuration for API compilation, including DB, local trace, and local workspace package project references. | Root TS config, `packages/db`, `packages/local-trace`, `packages/local-workspace` | Root `tsc -b` |

## Update Rule

When API source files, package dependencies, routes, provider behavior, or
consumers change, update this README in the same change.
