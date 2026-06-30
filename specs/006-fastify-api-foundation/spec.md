# Feature Specification: Fastify Product API Foundation

**Feature Branch**: `006-fastify-api-foundation`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 6: implement Fastify Product API foundation from `docs/persona_memory_v10/architecture/00-system-overview.md` and `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`.

## User Scenarios & Testing

### User Story 1 - Start a Fastify Product API App (Priority: P1)

Developers can create the Product API process through a Fastify app factory and verify system health/readiness without starting long-running workflows.

**Why this priority**: Later route slices need a stable app/plugin/error boundary before adding product commands.

**Independent Test**: Fastify injection tests build the app and call system routes without a listening network port.

**Acceptance Scenarios**:

1. **Given** the API app factory, **When** `/api/system/health` is called, **Then** it returns a typed JSON response.
2. **Given** the API app factory, **When** readiness is called, **Then** it returns dependency-neutral foundation readiness data without claiming provider/DB workflows are implemented.

---

### User Story 2 - Parse Routes Through Zod and Return Typed Errors (Priority: P1)

API routes can parse query/body inputs with Zod and return redacted typed errors instead of leaking runtime details.

**Why this priority**: Product API routes must use Zod parser authority and typed API errors before command routes exist.

**Independent Test**: Invalid route input returns a stable validation error envelope and does not expose secrets.

**Acceptance Scenarios**:

1. **Given** an invalid query parameter, **When** a system route runs, **Then** the route helper returns `400` with a typed validation error.
2. **Given** an internal error containing a secret-shaped URL, **When** the error handler formats it, **Then** the response redacts secret material.

---

### User Story 3 - Export OpenAPI Without Manual DTO Builders (Priority: P1)

The API app exposes an OpenAPI JSON document generated from the route registry and does not create `/test` or manual DTO construction routes.

**Why this priority**: The web shell and later API contracts need an inspectable contract surface that does not become a fake product state path.

**Independent Test**: OpenAPI export contains the registered routes and scans prove no `/test` API route exists.

**Acceptance Scenarios**:

1. **Given** the API app, **When** `/openapi.json` is called, **Then** it returns an OpenAPI document with system routes.
2. **Given** source scans, **When** route paths are inspected, **Then** no `/test` route or manual DTO builder exists.

### Edge Cases

- `AUTH_SECRET` is missing in the current local env; auth/session middleware is not implemented in this foundation slice.
- Provider-backed health is not executed in this slice; provider checks are required when provider-backed routes are added.
- OpenAPI export must not rely on fake DTO data.
- Fastify app creation must be testable through injection and must not bind a port unless the server entrypoint is run.

## Requirements

### Functional Requirements

- **FR-001**: `apps/api` MUST use Fastify as the Product API framework.
- **FR-002**: API route helpers MUST parse request input with Zod.
- **FR-003**: API error handling MUST return typed, redacted JSON error envelopes.
- **FR-004**: API system routes MUST include health and readiness endpoints.
- **FR-005**: API MUST export OpenAPI JSON for registered routes.
- **FR-006**: The API foundation MUST include an app factory and a server entrypoint.
- **FR-007**: Tests MUST prove system routes, validation errors, OpenAPI export, and no `/test` route.
- **FR-008**: `apps/api/README.md` MUST list current code files, business logic, dependencies, and consumers.

### Key Entities

- **ApiApp**: Fastify instance configured with routes and error handling.
- **ApiErrorEnvelope**: Stable error response with code, message, request id, and optional issues.
- **ZodRouteDefinition**: Route registry entry that includes method, path, input parser, response description, and OpenAPI metadata.
- **OpenApiDocument**: JSON contract export derived from registered route definitions.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Fastify injection tests pass for health, readiness, validation error, and OpenAPI export.
- **SC-002**: `pnpm api:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-003**: Scans show no `/test` route, no manual DTO builder, no Hono/Express parallel API framework, and no direct Redis/BullMQ writes in API code.

## Assumptions

- Task 6 does not implement product command/query routes beyond system foundation routes.
- Task 6 may add Fastify and Zod dependencies to `apps/api`.
- Auth/session guards will be added in a later slice after an explicit auth secret/config decision.
