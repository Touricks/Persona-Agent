# apps/api

Status: v8 Phase 0 DB import, queue producer, and provider audit runtime
Owner: Backend/Contracts/Data
Last Updated: 2026-06-27

## Purpose

Hono API surface for Persona Agent. Current behavior includes health and ready
checks, restart-context reporting, provider environment inspection, redacted
provider readiness diagnostics, Redis queue readiness inspection, request
logging, shared error/validation helpers, v8 route registry, DB-backed source
import, typed BullMQ task enqueueing, person creation, speaker binding,
analysis lens creation,
correction-to-canonical message conversion, evidence-window build,
provider-output parsing, provider trace persistence/list audit, observation validation routes, persona
commit/document/restore routes, commit-pinned persona answer routes, and
workspace audit metadata.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines API package scripts and workspace dependencies, including BullMQ for the typed task producer. | `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/persona-core`, `bullmq` | Root `pnpm dev`, `pnpm typecheck`, service startup |
| `src/app.ts` | Builds the Hono app, CORS policy, health/ready routes, restart context, v8 route registry, source, identity, evidence, persona, answer, and audit routes; accepts source-import and queue-readiness dependency injection for integration tests. | `hono`, local middleware, route modules | `src/server.ts`, tests |
| `src/env.ts` | Reads runtime env and locates root `.env.local` from nested app cwd. | Node `fs`, Node `path` | `src/server.ts`, tests |
| `src/index.ts` | Public package entry exporting `createApp`. | `src/app.ts` | Future API imports |
| `src/middleware/errors.ts` | Converts thrown errors into shared API error envelopes. | `hono`, `@persona-agent/contracts` | `src/app.ts` |
| `src/middleware/logging.ts` | Adds request IDs and structured request logs. | `hono`, `@persona-agent/contracts`, local logger | `src/app.ts` |
| `src/middleware/validation.ts` | Parses JSON request bodies with Zod schemas and shared error responses. | `hono`, `zod`, `@persona-agent/contracts` | Future route handlers |
| `src/observability/logger.ts` | Configures the API Pino logger and request log field shape. | `pino` | `src/middleware/logging.ts` |
| `src/provider.ts` | Converts API env into provider health/config objects, provider instances, redacted provider readiness diagnostics, and redacted Redis queue-readiness profiles. | `@persona-agent/ai` | `src/server.ts`, ready routes, provider-backed routes/tests |
| `src/routes/audit.ts` | Exposes workspace audit metadata including mounted route paths, v8 contract surface, and runtime guardrails. | `hono`, `@persona-agent/contracts`, route registry | Web `/test` audit page, contract/E2E tests |
| `src/routes/evidence-windows.ts` | Builds deterministic EvidenceWindow arrays from supplied canonical timeline messages, speaker bindings, and window policy. | `hono`, `@persona-agent/contracts`, `@persona-agent/persona-core`, local validation | Evidence audit page, contract tests |
| `src/routes/identity.ts` | Implements people, speaker binding, analysis lens, and correction canonical-message POST routes using v8 contracts and persona-core identity policy. | `hono`, `@persona-agent/contracts`, `@persona-agent/persona-core`, local validation | Web binding page, contract tests |
| `src/routes/index.ts` | Exposes P0 route registry through `/api/v1/routes` using shared API envelope contracts and marks mounted import, identity, evidence, provider trace, persona, answer, and audit routes. | `hono`, `@persona-agent/contracts` | `src/app.ts`, tests |
| `src/routes/observations.ts` | Validates CandidateObservation evidence against source quotes/window membership and returns ObservationRecord/EvidenceRef or rejection data. | `hono`, `@persona-agent/contracts`, `@persona-agent/persona-core`, local validation | Evidence audit page, contract tests |
| `src/routes/persona-answers.ts` | Creates commit-pinned PersonaAnswer and AnswerTrace records from a supplied PersonaDocument, returns no_answer without provider evidence, and calls the configured provider for evidence-backed answers. | `hono`, `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/persona-core`, local provider/env helpers | Web answer page, answer contract tests |
| `src/routes/persona.ts` | Builds PersonaRepositoryCommit/PersonaSnapshot/PersonaHead results, assembles PersonaDocuments, and creates restore commits from supplied v8 DTOs. | `hono`, `@persona-agent/contracts`, `@persona-agent/persona-core`, local validation | Web persona page, contract tests |
| `src/routes/sources.ts` | Implements source import POST route that runs core DB migrations, normalizes Feishu/JSONL input, persists SourceDocument/canonical timeline/import quality/outbox rows through Postgres, reads response data back from persistence, and maps unavailable Postgres to a typed dependency error. | `hono`, `@persona-agent/contracts`, `@persona-agent/db`, `@persona-agent/persona-core`, local env/validation | Web import page, contract and DB import integration tests |
| `src/routes/window-extractions.ts` | Parses supplied provider output by domain schema, persists provider trace audit records through Postgres, and lists redacted provider trace summaries without raw provider output or secrets. | `hono`, `@persona-agent/ai`, `@persona-agent/contracts`, `@persona-agent/db`, local validation | Evidence audit page, `/test` provider trace table, contract tests |
| `src/server.ts` | Starts the Hono server on configured port and logs provider availability. | `@hono/node-server`, local app/env/provider | Local API service |
| `src/tasks/bullmq-task-client.ts` | Implements the typed API task producer, validates job payloads, computes deterministic job ids, enqueues real BullMQ jobs, reports dependency-unavailable Redis errors, and closes created queues. | `bullmq`, `@persona-agent/contracts` | API/business services that need background jobs, queue integration tests |
| `src/tasks/index.ts` | Public task-client barrel. | `src/tasks/task-client.ts`, `src/tasks/bullmq-task-client.ts` | Future API route/service imports |
| `src/tasks/task-client.ts` | Defines the behavior-level API task client interface and enqueue result shape. | `@persona-agent/contracts` | BullMQ task client, future API import continuations |
| `tsconfig.json` | TypeScript project configuration for API compilation, including the DB package project reference. | Root TS config, `packages/db` | Root `tsc -b` |

## Update Rule

When API source files, package dependencies, routes, provider behavior, or
consumers change, update this README in the same change.
