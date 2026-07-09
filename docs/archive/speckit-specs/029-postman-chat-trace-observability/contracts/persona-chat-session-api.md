# Contract: Persona Chat Session API

## POST `/api/workspaces/:workspaceId/persona-chat/sessions`

Starts a durable Persona Chat session for a target role with an active PersonaDocument.

### Request

```json
{
  "targetRoleId": "role_target_123",
  "defaultCommitId": "commit_123",
  "title": "Optional chat title"
}
```

`defaultCommitId` is optional. When omitted, the API resolves the active PersonaHead commit for the target role.

### Response `201`

```json
{
  "session": {
    "id": "chat_session_123",
    "workspaceId": "workspace_123",
    "personaAgentId": "persona_agent_123",
    "targetRoleId": "role_target_123",
    "defaultCommitId": "commit_123",
    "status": "active",
    "title": "Optional chat title",
    "createdAt": "2026-07-01T00:00:00.000Z",
    "updatedAt": "2026-07-01T00:00:00.000Z"
  },
  "targetRole": {
    "id": "role_target_123",
    "displayName": "Target Person",
    "hasActivePersonaDocument": true,
    "activeCommitId": "commit_123",
    "activeCommitNumber": 1
  },
  "activeCommitId": "commit_123"
}
```

### Error Codes

| HTTP | Code | Meaning |
|---:|---|---|
| 400 | `PERSONA_CHAT_TARGET_NOT_READY` | Target has no active PersonaDocument or active commit. |
| 404 | `WORKSPACE_NOT_FOUND` | Workspace does not exist. |
| 404 | `TARGET_ROLE_NOT_FOUND` | Target role does not exist in workspace or is not a target role. |
| 404 | `PERSONA_COMMIT_NOT_FOUND` | Provided commit id does not belong to the selected target role. |
| 503 | `API_DEPENDENCY_MISSING` | Persona Chat service is not configured. |

### Next Proxy

`apps/web/app/api/workspaces/[workspaceId]/persona-chat/sessions/route.ts` forwards the same method/body to the Product API and preserves response status and envelopes.
