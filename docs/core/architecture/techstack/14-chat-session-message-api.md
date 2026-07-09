# Architecture 14: Persona Chat Session Detail And Message API

Status: current baseline for chat session/message API (audited 2026-07-06); extended by chat E-series (session identity/summary) — see ../modules/chat/chat-execution-plan.md

## Purpose

This slice turns Persona Chat from a session-start card into a durable chat surface. It adds a chat session detail page, message read/write APIs, and a durable `chat-response` outbox intent for future worker execution.

## Scope

Implemented in this slice:

- `/workspaces/:workspaceId/chat/:sessionId`
- session list/detail read APIs;
- message list API;
- user-message send API;
- response-status read API;
- same-origin Next proxies;
- versioned Postman smoke collection copied from `docs/logs/postman/root.json`.

Not implemented in this slice:

- provider-backed Persona reply generation;
- DeepAgent orchestration;
- `chat-response` worker startup;
- chat transcript import;
- proactive messages;
- profile memory updates from ordinary chat.

## Durable Flow

```text
browser composer
-> Next same-origin proxy
-> Fastify Product API
-> PersonaChatService
-> PersonaChat repository transaction
-> persona_chat_messages(sender=user)
-> queue_outbox(chat-response/generate_persona_chat_reply)
-> responseStatus=pending
```

The outbox payload is:

```json
{
  "workspaceId": "workspace_123",
  "sessionId": "chat_session_123",
  "userMessageId": "chat_message_123"
}
```

The outbox idempotency key is:

```text
chat:{sessionId}:{userMessageId}
```

The deterministic outbox `job_id` follows the worker registry convention:

```text
pm_chat_response_{sha256(chat:{sessionId}:{userMessageId}).slice(0, 32)}
```

## Product Rules

- The client can author only `messageText`.
- The backend owns message ids, sender, reply status, trace ids, toolcall ids, commit ids, and queue ids.
- The send-message transaction must not create `persona_agent` replies.
- Ordinary chat must not update `persona_documents`, `persona_heads`, `persona_profile_blocks`, profile build state, source state, or canonical source rows.
- Redis/BullMQ is runtime delivery only; Postgres `queue_outbox` is the durable handoff.

## UI Rules

- Session start success shows `Open Chat` as the primary next action.
- `Open Trace` remains secondary and audit-oriented.
- The session page shows an empty state for no messages.
- After send, the page shows the persisted user message and a pending reply state.
- The page must not synthesize fake Persona Agent replies.
- Refreshing the page rereads user-message response status from Product API durable rows rather than browser state.

## Validation

Required gates:

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
npx -y pnpm@9.15.4 web:check
git diff --check
```

Manual smoke must include sending a message, refreshing the chat page, and confirming the outbox intent exists without a fake Persona Agent reply.
