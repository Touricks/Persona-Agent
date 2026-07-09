# Contract: Persona Chat Session Detail And Message API

All routes are workspace scoped and use existing Product API error envelopes.

## GET `/api/workspaces/:workspaceId/persona-chat/sessions`

Lists workspace Persona Chat sessions.

### Response `200`

```json
{
  "sessions": [
    {
      "id": "chat_session_123",
      "workspaceId": "workspace_123",
      "personaAgentId": "persona_agent_123",
      "targetRoleId": "role_target_123",
      "defaultCommitId": "persona_commit_123",
      "status": "active",
      "createdAt": "2026-07-01T00:00:00.000Z",
      "updatedAt": "2026-07-01T00:00:00.000Z"
    }
  ]
}
```

## GET `/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId`

Reads session metadata and target/default commit display context.

### Response `200`

```json
{
  "session": {
    "id": "chat_session_123",
    "workspaceId": "workspace_123",
    "personaAgentId": "persona_agent_123",
    "targetRoleId": "role_target_123",
    "defaultCommitId": "persona_commit_123",
    "status": "active",
    "createdAt": "2026-07-01T00:00:00.000Z",
    "updatedAt": "2026-07-01T00:00:00.000Z"
  },
  "targetRole": {
    "id": "role_target_123",
    "displayName": "Target Person",
    "note": "Optional note",
    "profileClass": "target"
  },
  "defaultCommitId": "persona_commit_123",
  "activeCommitNumber": 2,
  "activeCommitCreatedAt": "2026-07-01T00:00:00.000Z"
}
```

## GET `/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages`

Lists persisted immutable chat messages.

### Response `200`

```json
{
  "messages": []
}
```

## POST `/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages`

Persists one user message and queues the Phase 2 chat response intent.

### Request

```json
{
  "messageText": "你好"
}
```

### Response `202`

```json
{
  "message": {
    "id": "chat_message_123",
    "sessionId": "chat_session_123",
    "sender": "user",
    "text": "你好",
    "createdAt": "2026-07-01T00:00:00.000Z"
  },
  "responseStatus": {
    "sessionId": "chat_session_123",
    "userMessageId": "chat_message_123",
    "status": "pending"
  },
  "outbox": {
    "queueName": "chat-response",
    "jobName": "generate_persona_chat_reply",
    "jobId": "pm_chat_response_...",
    "idempotencyKey": "chat:chat_session_123:chat_message_123"
  }
}
```

## GET `/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages/:userMessageId/response-status`

Reads reply generation status for one user message.

### Response `200`

```json
{
  "sessionId": "chat_session_123",
  "userMessageId": "chat_message_123",
  "status": "pending"
}
```

## Expected Errors

| HTTP | Code | Meaning |
|---:|---|---|
| 400 | `PERSONA_CHAT_MESSAGE_INVALID` | Message text is empty or too long. |
| 400 | `PERSONA_CHAT_SESSION_NOT_ACTIVE` | Session is not active. |
| 400 | `PERSONA_CHAT_TARGET_NOT_READY` | No default/active commit can be resolved. |
| 404 | `WORKSPACE_NOT_FOUND` | Workspace does not exist. |
| 404 | `CHAT_SESSION_NOT_FOUND` | Session does not belong to workspace. |
| 404 | `CHAT_MESSAGE_NOT_FOUND` | User message does not belong to session. |
| 503 | `API_DEPENDENCY_MISSING` | Service dependency is deliberately omitted in DI tests. |
