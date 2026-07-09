# Contract: Persona Chat Response Worker Orchestrator

## Queue Contract

Queue: `chat-response`

Job name: `generate_persona_chat_reply`

Payload:

```json
{
  "workspaceId": "workspace_...",
  "sessionId": "persona_chat_session_...",
  "userMessageId": "persona_chat_message_..."
}
```

Idempotency key:

```text
chat:{sessionId}:{userMessageId}
```

Expected handler result:

```json
{
  "status": "completed",
  "sessionId": "persona_chat_session_...",
  "userMessageId": "persona_chat_message_...",
  "personaMessageId": "persona_chat_message_...",
  "traceId": "persona_chat_trace_...",
  "replyStatus": "answered"
}
```

Duplicate delivery result:

```json
{
  "status": "already_completed",
  "sessionId": "persona_chat_session_...",
  "userMessageId": "persona_chat_message_...",
  "personaMessageId": "persona_chat_message_...",
  "traceId": "persona_chat_trace_...",
  "replyStatus": "answered"
}
```

## Orchestrator Contract

Method:

```ts
generateReply(input: {
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
}): Promise<PersonaChatReplyPersistenceResult>
```

Required ordering:

```text
load session/user message
-> resolve target role and commit
-> inspect user message hints
-> call profile read tools
-> call assess_persona_reply_status
-> call persona.reply.generate.v1 provider
-> parse final output
-> persist persona_agent message
-> persist persona_chat_tool_calls
-> persist persona_chat_traces
```

## Provider Output Contract

Provider surface: `persona.reply.generate.v1`

Output schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["messageText"],
  "properties": {
    "messageText": {
      "type": "string",
      "minLength": 1
    },
    "optionalActionHint": {
      "type": "string",
      "enum": ["ask_user_to_clarify", "suggest_more_conversation_import"]
    }
  }
}
```

Forbidden output fields:

- `replyStatus`
- `workspaceId`
- `sessionId`
- `roleId`
- `commitId`
- `traceId`
- `personaMessageId`

## Error Classification

| Condition | Classification |
|---|---|
| Provider HTTP 429/500/network timeout | `retryable_provider` |
| Provider HTTP 401/403/config missing | `retryable_provider` until operator fixes provider config |
| Postgres/Redis transient dependency failure | `retryable_dependency` |
| Missing session/user message/workspace mismatch | `final_validation` |
| Provider completed with invalid final output schema | `final_validation` |
| Final reply contradicts locked status or tries to overwrite status | `final_invariant` |

## Persistence Contract

Success must persist:

- one existing `user` message remains;
- one new `persona_agent` message;
- tool calls for profile read, reply-status, and final provider;
- one persona chat trace linking user message to persona reply;
- saved reply status equals reply-status tool output.

Success must not persist:

- PersonaVersionCommit;
- PersonaDocument;
- PersonaHead movement;
- profile build run/step;
- source document/canonical message rows.
