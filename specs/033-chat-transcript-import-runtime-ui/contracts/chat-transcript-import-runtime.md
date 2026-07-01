# Contract: Chat Transcript Import Runtime And UI

## Product API

### POST /api/workspaces/:workspaceId/chat-transcript-imports

Imports one Persona Chat session as an explicit `agent_chat_transcript` source and queues the normal Profile Build workflow.

Request:

```json
{
  "sessionId": "chat_session_...",
  "allowedUpdateOwnerRoleId": "role_user_owner",
  "policyVersion": "persona-memory-v10-p0",
  "promptVersion": "prompt.agent-chat-import.v1",
  "retentionPolicy": "discard_after_successful_merge",
  "modelRef": "optional-model-ref"
}
```

Success response: `201` with existing `AgentChatTranscriptImportResult`.

Required success fields:

- `transcriptSource.sourceKind = "agent_chat_transcript"`
- `transcriptSource.importPolicy = "user_messages_only_with_agent_context"`
- `sourceDocument.sourceKind = "agent_chat_transcript"`
- `speakerBindings[]`
- `canonicalMessageCount`
- `profileBuild.run.status = "queued"`
- `profileBuild.outbox.queueName = "profile-build"`
- `importPolicy = "user_messages_only_with_agent_context"`

Typed errors:

- `CHAT_SESSION_NOT_FOUND`: session is missing or not in workspace.
- `CHAT_SESSION_NOT_IMPORTABLE`: session is deleted or otherwise not importable.
- `CHAT_TRANSCRIPT_EMPTY`: no user messages exist in the session.
- `ALLOWED_OWNER_ROLE_NOT_FOUND`: owner role missing.
- `ALLOWED_OWNER_ROLE_NOT_TARGET`: owner role is not a target.
- `SIMULATED_TARGET_IMPORT_FORBIDDEN`: owner role is the Persona Agent target role for the session.
- `SESSION_TARGET_ROLE_NOT_IMPORTABLE`: Persona Agent target cannot be used as context.
- `API_DEPENDENCY_MISSING`: allowed only in deliberate DI tests.

Duplicate behavior:

- Repeating the same import request for a session returns the existing imported source/profile-build result or a clear typed conflict. The planned implementation prefers idempotent existing result.

## Next Proxy

### POST /api/workspaces/[workspaceId]/chat-transcript-imports

Same-origin proxy to the Product API route. It must preserve upstream status codes and typed error envelopes.

## UI Contract

Chat session page:

- Show `Import this chat to memory` only when `messages.length > 0`.
- Confirmation dialog copy must state that ordinary chat does not update memory automatically.
- Submit payload uses session id, current target role id as policy context, and a user-owner role id selected from backend-owned data.
- Success panel shows source id, profile build run id, source kind, and links to Profile Build and Trace.
- Error panel shows typed Product API error code and message.

Trace Console:

- No write import action.
- No `Import transcript`, rerun, or manual DTO builder button.
