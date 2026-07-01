# Data Model: Persona Chat Trace Detail UI And Proxies

## Existing Entities

### TraceConsoleChatDetailResponse

Read-only contract returned by existing Product API routes.

Fields:

- `session`: `PersonaChatSession`
- `messages`: `PersonaChatMessage[]`
- `toolCalls`: `PersonaChatToolCall[]`
- `traces`: `PersonaChatTrace[]`
- `replyStatusAudit`: `TraceConsoleReplyStatusAudit`
- `issues`: `TraceIssue[]`

### PersonaChatToolCall

Fields used by the UI:

- `id`
- `toolName`
- `toolKind`
- `status`
- `inputSummary`
- `outputSummary`
- `createdAt`
- `userMessageId?`

The UI renders calls in returned order and highlights:

- profile read tools;
- `assess_persona_reply_status`;
- final `persona.reply.generate.v1`.

### PersonaChatTrace

Fields used by the UI:

- `id`
- `userMessageId`
- `targetRoleIds`
- `usedPersonaCommitIds`
- `usedProfileBlockIds`
- `toolCallTraceIds`
- `replyStatus`
- `createdAt`

### PersonaChatMessage

Fields used by the UI:

- `id`
- `sender`
- `text`
- `replyStatus?`
- `createdAt`

For message-level detail, the backend read model should contain the selected user message and the associated `persona_agent` message where available.

## Derived UI Evidence

### Ordered Tool Call Proof

Derived from `toolCalls`:

- find first `assess_persona_reply_status`;
- find first final provider call, expected `persona.reply.generate.v1` or `generate_persona_reply`;
- show whether the status call index is before the final provider call index.

### Saved Status Equality Proof

Derived from `traces` and `messages`:

- status tool output value from the `assess_persona_reply_status` output summary;
- trace `replyStatus`;
- persona-agent message `replyStatus`;
- visible equality indicator when they match.

### Redacted Summary Rendering

Render summaries as bounded key/value text. Do not expose secrets or raw provider payloads.

## No New Tables

This phase adds no migrations and no product write paths.
