# Data Model: Agent Chat Transcript Import

## AgentChatTranscriptImportRequest

- `sessionId`: Persona Chat session selected by the user.
- `allowedUpdateOwnerRoleId`: target workspace role that owns the imported user memory.
- `sourceDocumentId`: optional idempotency id for the generated `agent_chat_transcript` source.
- `retentionPolicy`: source retention policy, defaulting to discard after successful merge.
- `policyVersion`, `promptVersion`, `modelRef`: profile-build workflow metadata.

## AgentChatTranscriptImportResult

- `sourceDocument`: generated `agent_chat_transcript` source document.
- `speakerBindings`: confirmed `user` and `persona_agent` source speaker bindings.
- `profileBuild`: queued Profile Build run and durable outbox summary.
- `importPolicy`: always `user_messages_only_with_agent_context`.

## Persistence Rules

- `source_documents.source_kind = agent_chat_transcript`.
- Canonical messages contain user messages as `human_message` and persona-agent messages as context `human_message`.
- `assistant_system` messages are omitted from canonical evidence and counted in import warnings.
- `targetRoleIds` on the queued profile build contains only `allowedUpdateOwnerRoleId`.
- `contextRoleIds` contains the Persona Chat session target role when it differs from the allowed owner role.
