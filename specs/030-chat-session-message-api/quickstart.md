# Quickstart: Persona Chat Session Detail And Message API Skeleton

## Prerequisites

```bash
docker compose up -d postgres redis minio
npx -y pnpm@9.15.4 local:provider:check
```

Start the local app stack using the repository's normal local runtime command.

## Validation Scenario

1. Open a workspace with at least one target role that has an active PersonaDocument.
2. Open `/workspaces/:workspaceId/chat`.
3. Click `Start session` for an active target.
4. Click `Open Chat`.
5. Confirm the URL is `/workspaces/:workspaceId/chat/:sessionId`.
6. Confirm the page shows session header, target role, default commit metadata, empty state, composer, and send button.
7. Send `你好`.
8. Refresh the page and confirm the user message persists.
9. Confirm the UI shows a pending Persona Agent reply state and no fake reply.
10. Confirm Product API/DB trace shows one `queue_outbox` intent for `chat-response / generate_persona_chat_reply`.

## API Smoke

Use the versioned Postman collection created for this slice:

```text
docs/logs/postman/version/{YYYYMMDDHHmm}-chat-session-message-api.json
```

The collection must be copied from `docs/logs/postman/root.json` before adding this module's route checks.

## Required Commands

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
npx -y pnpm@9.15.4 web:check
git diff --check
```
