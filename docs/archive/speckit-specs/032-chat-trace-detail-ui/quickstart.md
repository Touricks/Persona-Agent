# Quickstart: Persona Chat Trace Detail UI And Proxies

## Preconditions

- Local API/Web/Worker are running.
- A workspace has at least one completed Persona Chat response from Phase 2.

## Manual Smoke

1. Open `/workspaces/:workspaceId/chat/:sessionId`.
2. Confirm the completed user message shows `Persona Agent reply completed`.
3. Click the reply's `Open Trace` link.
4. Confirm the browser opens `/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId`.
5. Confirm the page shows:
   - selected user message;
   - persona-agent reply;
   - profile read tool calls;
   - `assess_persona_reply_status`;
   - final response provider summary;
   - saved `replyStatus`;
   - proof that reply-status happened before final response.
6. Open `/workspaces/:workspaceId/trace/chat/:sessionId`.
7. Confirm session metadata, target role, commit ids, message count, tool call count, trace count, and reply-status audit summary are visible.
8. Confirm no write buttons, rerun buttons, import actions, `/test`, or manual DTO builder controls appear.

## Automated Gates

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check
```

## Drift Scans

```bash
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps/web/src/trace apps/web/src/chat apps/web/app/api/workspaces packages/db/src/trace-console-repository.ts -i
rg -n "POST|PUT|PATCH|DELETE|rerun|generate|import transcript|manual DTO|manualDto|/test" apps/web/src/trace apps/web/app/workspaces apps/web/app/api/workspaces -i
rg -n "TEXT_API_KEY|Authorization|Bearer|DATABASE_URL|REDIS_URL|raw provider|raw PersonaDocument|persona_documents|persona_heads" apps/web/src/trace apps/web/app/api/workspaces packages/db/src/trace-console-repository.ts -i
```
