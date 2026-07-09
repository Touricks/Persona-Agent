# Data Model: Persona Chat Session Detail And Message API Skeleton

## PersonaChatSessionDetail

Read model for one durable session.

| Field | Source | Validation |
|---|---|---|
| `session` | `persona_chat_sessions` | belongs to workspace |
| `targetRole` | `workspace_roles` | `profile_class = target` |
| `defaultCommitId` | `persona_chat_sessions.default_commit_id` or active head | commit belongs to target |
| `activeCommitNumber` | `persona_version_commits.commit_number` | optional |
| `activeCommitCreatedAt` | `persona_version_commits.created_at` | optional ISO datetime |

## PersonaChatMessage

Existing immutable chat message DTO.

| Field | Source | Validation |
|---|---|---|
| `id` | `persona_chat_messages.id` | backend-owned |
| `sessionId` | `persona_chat_messages.session_id` | belongs to session |
| `sender` | `persona_chat_messages.sender` | `user`, `persona_agent`, or `assistant_system` |
| `text` | `persona_chat_messages.text` | non-empty |
| `replyStatus` | `persona_chat_messages.reply_status` | present only for persona replies |
| `createdAt` | `persona_chat_messages.created_at` | ISO datetime |

## SendPersonaChatMessageRequest

User-authored command payload.

| Field | Required | Validation |
|---|---:|---|
| `messageText` | yes | trimmed non-empty string with contract length limit |

Forbidden client fields: sender, replyStatus, commitId, traceId, toolcall ids, message id, workspace id, session id, backend ids.

## SendPersonaChatMessageResponse

Command result after the Product API transaction commits.

| Field | Source |
|---|---|
| `message` | persisted `PersonaChatMessage` with `sender=user` |
| `responseStatus` | pending response-status read model |
| `outbox` | queue outbox summary for `chat-response / generate_persona_chat_reply` |

## ChatResponseStatus

Read model for a user message's reply generation status.

| Status | Meaning |
|---|---|
| `pending` | user message exists and no persona reply/trace is completed yet |
| `completed` | a persona reply or chat trace exists for the user message |
| `failed` | durable outbox/worker state has final failure evidence |

Phase 1 normally returns `pending`.

## QueueOutbox Intent

Durable handoff row created with the user message.

| Field | Value |
|---|---|
| queue | `chat-response` |
| job | `generate_persona_chat_reply` |
| payload | `{ workspaceId, sessionId, userMessageId }` |
| idempotency key | `chat:{sessionId}:{userMessageId}` |

State transition:

```text
session active
-> user message persisted
-> chat-response outbox pending
-> Phase 2 worker eventually writes persona reply and trace
```
