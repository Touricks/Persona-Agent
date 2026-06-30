# Data Model: Restore and Retention

## RestorePersonaHeadRequest

- `workspaceId`: workspace boundary.
- `targetRoleId`: target role.
- `toCommitId`: existing commit for the same target role.
- `requestedBy`: `user` or `admin`.

## RestorePersonaHeadResult

- `head`: active PersonaHead after restore.
- `headMovementAudit`: audit DTO with reason `restore`.

## RetentionCleanupResult

- `workspaceId`
- `profileBuildRunId`
- `discardedSourceDocumentIds`
- `redactedCanonicalMessageCount`

## Boundary Rules

- Restore writes only head pointer and audit.
- Retention cleanup updates source/canonical state only.
- PersonaDocuments and PersonaVersionCommits remain readable.
