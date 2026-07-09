# Data Model: Fastify Product API Foundation

## ApiErrorEnvelope

- `error.code`: stable error code.
- `error.message`: redacted human-readable message.
- `error.requestId`: request id from header or Fastify request id.
- `error.issues`: optional validation issue summaries.

## SystemHealthResponse

- `status`: `ok`.
- `service`: `persona-memory-api`.
- `timestamp`: ISO timestamp.
- `verbose`: whether the caller requested verbose output.

## SystemReadinessResponse

- `status`: `ready`.
- `service`: `persona-memory-api`.
- `checks`: array of dependency-neutral foundation checks.

## ZodRouteDefinition

- `method`
- `url`
- `operationId`
- `summary`
- `tags`
- `querySchema`
- `bodySchema`
- `responseDescription`
- `handler`

## OpenApiDocument

- `openapi`: `3.1.0`
- `info`
- `paths`

## Boundary Rules

- API route helpers parse with Zod before handlers see typed input.
- API code does not import BullMQ or write Redis directly.
- API code does not synthesize product DTOs through a `/test` or manual builder route.
- Long-running commands will enqueue through typed worker/outbox boundaries in later slices.
