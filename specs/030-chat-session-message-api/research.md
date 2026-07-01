# Research: Persona Chat Session Detail And Message API Skeleton

## Decision: Keep Persona Chat routes under `/persona-chat/sessions`

**Rationale**: The existing route is `POST /api/workspaces/:workspaceId/persona-chat/sessions`, and the s1 prompt explicitly says not to introduce a parallel `/chat/sessions` namespace unless the project already uses it.

**Alternatives considered**: Adding `/api/workspaces/:workspaceId/chat/sessions` was rejected because it would duplicate the namespace and make Next proxy/API route maps harder to audit.

## Decision: Persist user message and outbox intent in one repository transaction

**Rationale**: The Product API must return only after Postgres has durable product truth for the user message and durable queue handoff. Redis/BullMQ runtime delivery can lag without losing product truth.

**Alternatives considered**: Enqueueing directly to BullMQ from the API was rejected because architecture 03 requires Postgres `queue_outbox` as durable handoff.

## Decision: Phase 1 response status is a durable read model, not worker state

**Rationale**: The `chat-response` worker is intentionally out of scope. `pending` can be derived from a user message with no persona reply/trace yet and an outbox intent.

**Alternatives considered**: Polling BullMQ state directly was rejected because Redis/BullMQ is runtime delivery only.

## Decision: Do not add request-authored idempotency in Phase 1

**Rationale**: Existing contracts do not have a request-idempotency convention. Phase 1 can still create a deterministic outbox idempotency key after the backend creates a user message id. Duplicate browser sends may create distinct user messages; duplicate outbox creation for one persisted message must be avoided.

**Alternatives considered**: Adding a client-supplied idempotency key was rejected because it expands the public API beyond s1 and needs a cross-route policy.

## Decision: Use a versioned Postman collection copied from `root.json`

**Rationale**: `AGENTS.md` requires feature-specific additions to copy `docs/logs/postman/root.json` into `docs/logs/postman/version/{timestamp}-{summary}.json` instead of editing `root.json`.

**Alternatives considered**: Editing `root.json` was rejected by the new Postman policy.

## Decision: Follow existing MUI patterns because MUI MCP is unavailable

**Rationale**: `tool_search` did not expose `useMuiDocs` or `fetchDocs`. Existing chat/profile pages already use MUI Card, Stack, Button, Alert, TextField-like patterns that are sufficient for this slice.

**Alternatives considered**: Introducing custom UI primitives was rejected because it would diverge from the app shell and current MUI theme.
