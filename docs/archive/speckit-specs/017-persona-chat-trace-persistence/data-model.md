# Data Model: Persona Chat Trace Persistence

## PersonaChatSession

- `id`
- `workspaceId`
- `personaAgentId`
- `targetRoleId`
- optional `defaultCommitId`
- `status`
- optional `title`
- `createdAt`
- `updatedAt`

## PersonaChatToolCall

- `id`
- `workspaceId`
- `sessionId`
- optional `userMessageId`
- `toolName`
- `toolKind`
- `inputSummary`
- `outputSummary`
- `status`
- `createdAt`

## Record Turn Input

- session and workspace ids
- user message text
- persona message text
- target role ids
- used commit ids
- used profile block ids
- tool call summaries
- tool-owned reply status
- prompt and policy versions

## Boundary Rules

- A turn is persisted atomically.
- A reply-status tool call is mandatory.
- Saved `PersonaChatMessage.replyStatus` and `PersonaChatTrace.replyStatus` must equal the status tool result.
