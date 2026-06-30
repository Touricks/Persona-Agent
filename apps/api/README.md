# apps/api

Status: Task 6 Fastify Product API foundation.

## Code Files

- `src/api.test.ts`: Fastify injection tests for system routes, Zod validation errors, redaction, OpenAPI export, and no `/test` route.
- `src/app.ts`: Fastify app factory that registers error handling, system routes, and OpenAPI export without binding a port.
- `src/errors.ts`: typed API error classes, validation mapping, redaction, and Fastify error handler registration.
- `src/index.ts`: public re-export entrypoint for API foundation modules.
- `src/openapi.ts`: OpenAPI 3.1 document builder from route metadata.
- `src/routes/system.ts`: dependency-neutral health and readiness routes.
- `src/server.ts`: network server entrypoint for local API process startup.
- `src/zod-route.ts`: Zod-powered Fastify route registration helper.

## Implemented Business Logic

- Fastify is the Product API framework boundary.
- System routes expose `/api/system/health` and `/api/system/ready` for foundation readiness without claiming DB/provider workflow completion.
- `registerZodRoute` parses route input with Zod before handlers receive typed values.
- API errors return typed, redacted JSON envelopes with request ids and optional validation issues.
- `/openapi.json` exports an OpenAPI 3.1 document for registered routes.
- The API foundation does not implement auth/session guards yet because local `AUTH_SECRET` is not configured.

## Dependencies

- Runtime: `fastify`, `zod`, `pino`.
- Test/dev inherited from the root workspace: TypeScript, Vitest, ESLint, and TypeScript ESLint.

## Consumers

- Current consumers: root `pnpm api:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/web`, product command/query routes, repository-backed orchestration services, worker task/outbox routes, and OpenAPI contract export.
