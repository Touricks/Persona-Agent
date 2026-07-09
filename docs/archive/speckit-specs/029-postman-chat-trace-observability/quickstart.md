# Quickstart: Postman, Persona Chat Entry, and Local Model Call Traces

## Prerequisites

```bash
npx -y pnpm@9.15.4 local:provider:check
npx -y pnpm@9.15.4 local:dev:start
```

Expected provider check fields:

- `provider_http=200`
- `provider_status=completed`
- `provider_response_id=present`

## Validate Persona Chat Session Start

1. Open `http://127.0.0.1:3000`.
2. Create or enter a workspace.
3. Import a source, bind source speakers, and run Profile Build until a target has an active PersonaDocument.
4. Open `/workspaces/:workspaceId/chat`.
5. Confirm active target roles are listed with commit metadata.
6. Click the session start action.
7. Confirm the page shows the created `chat_session_*` id.

## Validate Local Model Call JSONL

1. Set local trace configuration:

   ```bash
   export PERSONA_LOCAL_TRACE_ENABLED=true
   export PERSONA_LOCAL_WORKSPACE_DIR="$PWD/runtime/local-workspace"
   ```

2. Start worker/API/web with the repository local runtime commands.
3. Run a Profile Build.
4. Inspect:

   ```bash
   tail -n 5 runtime/local-workspace/.persona/traces/model-calls.jsonl
   ```

5. Verify each line is parseable JSON and contains no `TEXT_API_KEY` or `Authorization` field.

## Validate Postman Collection

1. Import `docs/logs/postman/persona-memory-main-flow.postman_collection.json` into Postman.
2. Set `baseUrl` to `http://127.0.0.1:8787`.
3. Run requests in folder order.
4. Verify collection variables fill in as requests complete.

## Validation Commands

```bash
npx -y pnpm@9.15.4 local:provider:check
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
npx -y pnpm@9.15.4 web:check
git diff --check
```
