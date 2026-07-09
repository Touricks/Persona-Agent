# Data Model: Persona Chat Profile Read Tools

## Tool Inputs

- `ListWorkspaceRolesToolInput`: `workspaceId`.
- `GetRoleProfileBlockInput`: `workspaceId`, `roleId`, optional `personaCommitId`, and section `role_profile | dialogue_style | decision_action`.
- `GetRelationshipProfileBlockInput`: `workspaceId`, `ownerRoleId`, `counterpartRoleId`, and optional `personaCommitId`.
- `SearchTopicProfileBlockInput`: `workspaceId`, `roleId`, `topicHint`, and optional `personaCommitId`.

## Tool Output

- `ProfileReadToolOutput`: `{ profileBlock: string }`.

The `profileBlock` string is the model-facing content. It may include role ids and commit ids selected by the orchestrator, but it must not expose raw PersonaDocument JSON or database rows.

## Persistence Reads

- `workspace_roles` for role listing.
- `persona_heads` to resolve active commit when no commit override is provided.
- `persona_version_commits` to validate explicit commit scope.
- `persona_profile_blocks` for role, relationship, and topic string blocks.

## Boundary Rules

- No profile read tool writes to Postgres.
- No profile read tool reads from `persona_documents`.
- Missing active heads or missing profile blocks fail explicitly.
