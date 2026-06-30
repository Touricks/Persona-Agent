# Data Model: Profile Merge and PersonaDocument Version Save

## SavePersonaVersionRequest

- `workspaceId`: workspace boundary.
- `profileBuildRunId`: source workflow run.
- `targetRoleId`: target role that owns the document.
- `documentVersion`: repository document format version.
- `personaDocument`: backend-merged five-domain PersonaDocument body.
- `sourceManifest`: source/run summary included in commit metadata.
- `profileChangeSummary`: trace-safe change summary.

## SavePersonaVersionResult

- `run`: updated profile build run.
- `commit`: created or existing PersonaVersionCommit when changed.
- `document`: saved PersonaDocument when changed.
- `head`: active PersonaHead after save.
- `headMovementAuditId`: audit row id when head moved.
- `status`: `completed` or `completed_no_delta`.

## Boundary Rules

- Only `conversation_profile_merge` creates commits.
- Duplicate document hash creates no new commit.
- Head update and audit row happen inside the same transaction as commit/document save.
