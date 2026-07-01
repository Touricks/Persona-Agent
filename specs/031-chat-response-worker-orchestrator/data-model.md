# Data Model: Persona Chat Response Worker Orchestrator

## ChatResponseJob

- `workspaceId`: workspace owning the session.
- `sessionId`: Persona Chat session id.
- `userMessageId`: existing user-authored message id.
- `idempotencyKey`: `chat:{sessionId}:{userMessageId}`.

Validation:

- Payload is parsed through queue task contracts.
- Session and message must belong to the workspace.
- Message sender must be `user`.

## PersonaChatOrchestratorInput

- `workspaceId`
- `sessionId`
- `userMessageId`

Relationships:

- Loads `PersonaChatSessionDetail`.
- Loads the existing `user` message.
- Uses the session target role and active/default commit.

## ProfileReadToolCall

- `toolName`: one of `list_workspace_roles`, `get_role_profile_block`, `get_relationship_profile_block`, `search_topic_profile_block`.
- `surfaceId`: registered provider-surface id.
- `inputSummary`: redacted metadata.
- `outputSummary`: short ProfileBlock summary.
- `profileBlockId`: optional block id from tool output.
- `status`: `succeeded` or `failed`.
- `durationMs`

Rules:

- Output to provider is ProfileBlock string, not raw DB row.
- Trace summary must not include full PersonaDocument JSON, secrets, or raw source text.

## ReplyStatusToolCall

- `toolName`: `assess_persona_reply_status`.
- `status`: `answered`, `needs_clarification`, or `insufficient_profile`.
- `reasonCode`
- `profileBlockIds`
- `clarificationSlot?`
- `shortBoundaryNote?`

Rules:

- Runs after profile retrieval.
- Becomes authoritative saved reply status.

## FinalReplyProviderCall

- `surfaceId`: `persona.reply.generate.v1`.
- `promptTemplateId`: `prompt.persona.reply.generate.v1`.
- `jsonSchemaId`: `schema.persona.reply.generate.output.v1`.
- `modelRef`: `TEXT_ENDPOINT_ID` value, redacted as model identifier only.
- `requestSummary`: locked status, profile block count, user message length.
- `responseSummary`: provider response id, output length, optional action hint.
- `tokenUsage?`
- `latencyMs`

Rules:

- Final output schema excludes `replyStatus`.
- Provider output cannot author backend ids.

## PersonaChatReplyPersistenceResult

- `status`: `created` or `already_completed`.
- `sessionId`
- `userMessageId`
- `personaMessageId`
- `traceId`
- `replyStatus`
- `toolCallTraceIds`
- `usedPersonaCommitIds`
- `usedProfileBlockIds`

State transitions:

```text
pending user message -> completed persona reply
pending user message -> failed status trace
completed persona reply -> already_completed on duplicate delivery
```

Forbidden transitions:

- Any ordinary chat generation transition to PersonaDocument, PersonaHead, ProfileBuildRun, source document, or PersonaVersionCommit writes.
