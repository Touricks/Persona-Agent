# Contract Notes: Persona Chat Trace Detail UI And Proxies

## Existing Product API Routes

```http
GET /api/workspaces/:workspaceId/trace
GET /api/workspaces/:workspaceId/trace/chat/:sessionId
GET /api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId
```

Response contracts are existing schemas:

- `traceConsoleOverviewResponseSchema`
- `traceConsoleChatDetailResponseSchema`

Typed error envelopes are forwarded unchanged by Next proxies.

## Required Next Same-Origin Proxies

```http
GET /api/workspaces/[workspaceId]/trace
GET /api/workspaces/[workspaceId]/trace/chat/[sessionId]
GET /api/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]
```

Proxy behavior:

- encode path params;
- preserve query string where applicable;
- call existing Product API base through shared proxy helper;
- parse successful chat detail responses through contracts;
- forward upstream typed error envelopes and HTTP status.

## Required Web Routes

```text
/workspaces/[workspaceId]/trace/chat/[sessionId]
/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]
```

## Read-Only Boundary

No POST/PATCH/PUT/DELETE routes are introduced. No Trace Console UI action may write data, rerun generation, import a transcript, or construct manual DTOs.
