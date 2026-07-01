# Postman Fixtures

Status: Accepted synthesis
Owner: API/testing maintainers
Last Updated: 2026-07-01
Applies To: Postman smoke variables and fixtures
Depends On: `docs/logs/postman/`
Blocks: Fixture changes
Decision State: Accepted

## 1. Fixture Ownership

Postman fixtures are smoke scaffolding, not product truth. Durable product state
must still come from Postgres through Product API routes.

## 2. Fixture Variables

Use generic collection variables:

- `baseUrl`
- `workspaceId`
- `sourceDocumentId`
- `targetRoleId`
- `contextRoleId`
- `profileBuildRunId`
- `chatSessionId`
- `userMessageId`

Do not put secrets or raw source text in fixture files.
