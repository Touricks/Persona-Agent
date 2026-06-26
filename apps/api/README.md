# apps/api

Status: v8 Phase 0 shell
Owner: Backend/Contracts/Data
Last Updated: 2026-06-27

## Purpose

Hono API surface for Persona Agent. Current behavior is limited to health,
restart-context reporting for v8 Phase 0 runtime status, provider environment
inspection, request logging, and shared error/validation helpers. It does not
yet implement v8 ingestion, evidence, persona, or answer routes.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines API package scripts and workspace dependencies. | `@persona-agent/ai`, `@persona-agent/contracts` | Root `pnpm dev`, `pnpm typecheck`, service startup |
| `src/app.ts` | Builds the Hono app, CORS policy, `/health`, `/api/health`, and `/v1/restart-context` with v8 Phase 0 runtime status and contract surface. | `hono`, local middleware | `src/server.ts`, tests |
| `src/env.ts` | Reads runtime env and locates root `.env.local` from nested app cwd. | Node `fs`, Node `path` | `src/server.ts`, tests |
| `src/index.ts` | Public package entry exporting `createApp`. | `src/app.ts` | Future API imports |
| `src/middleware/errors.ts` | Converts thrown errors into shared API error envelopes. | `hono`, `@persona-agent/contracts` | `src/app.ts` |
| `src/middleware/logging.ts` | Adds request IDs and structured request logs. | `hono`, `@persona-agent/contracts`, local logger | `src/app.ts` |
| `src/middleware/validation.ts` | Parses JSON request bodies with Zod schemas and shared error responses. | `hono`, `zod`, `@persona-agent/contracts` | Future route handlers |
| `src/observability/logger.ts` | Configures the API Pino logger and request log field shape. | `pino` | `src/middleware/logging.ts` |
| `src/provider.ts` | Converts API env into provider health/config objects and provider instances. | `@persona-agent/ai` | `src/server.ts`, future provider-backed routes |
| `src/server.ts` | Starts the Hono server on configured port and logs provider availability. | `@hono/node-server`, local app/env/provider | Local API service |
| `tsconfig.json` | TypeScript project configuration for API compilation. | Root TS config | Root `tsc -b` |

## Update Rule

When API source files, package dependencies, routes, provider behavior, or
consumers change, update this README in the same change.
