# Data Model: Persona Chat Transcript Import Runtime And UI

## AgentChatTranscriptImportRequest

- `sessionId`: Persona Chat session to import.
- `allowedUpdateOwnerRoleId`: target role representing the user-owned memory owner.
- `sourceDocumentId`: optional deterministic/idempotent source id supplied by worker or tests.
- `retentionPolicy`: optional source retention policy, defaulting to `discard_after_successful_merge`.
- `policyVersion`: import policy version.
- `promptVersion`: prompt/workflow version.
- `modelRef`: optional model reference passed into the queued Profile Build run.

Validation:

- Workspace id comes from the route path.
- Session must exist in the workspace.
- Session must include at least one user message.
- Allowed owner role must exist, be `target`, and must not equal the simulated Persona Agent target role.
- Session target role must be usable as relationship context and must not be `other`.

## AgentChatTranscriptSource

- `sourceKind`: always `agent_chat_transcript`.
- `workspaceId`: owning workspace.
- `sessionId`: imported Persona Chat session.
- `importPolicy`: `user_messages_only_with_agent_context`.
- `allowedUpdateOwnerRoleId`: only target role allowed to receive future profile build updates.
- `createdAt`: persisted source creation timestamp.

State:

- New imports create `source_documents.lifecycle_status = staged`.
- Duplicate imports return the existing imported source/profile-build result instead of creating another source.

## Transcript Speaker Bindings

- `user` source speaker binds to `allowedUpdateOwnerRoleId` with `bind_existing_target`.
- `persona_agent` source speaker binds to session target role with `bind_existing_context`.
- `assistant_system` messages are skipped from canonical transcript rows and are trace-only.

Policy:

- Persona Agent messages are relationship context only.
- Simulated target profile must not be updated from its own generated replies.

## Queued Profile Build

- `profile_build_runs.target_role_ids`: `[allowedUpdateOwnerRoleId]`.
- `profile_build_runs.context_role_ids`: `[sessionTargetRoleId]`.
- `profile_build_runs.status`: `queued`.
- Initial steps mirror the standard seven-step profile build skeleton.
- `queue_outbox`: pending `profile-build / start_profile_build` row.

## Import UI Result

- Displays `sourceDocument.id`.
- Displays `sourceDocument.sourceKind`.
- Displays `profileBuild.run.id`.
- Links to `/workspaces/:workspaceId/profile/build`.
- Links to `/workspaces/:workspaceId/trace`.

No UI state is product truth; reloads must be able to read durable state from backend routes or existing session data.
