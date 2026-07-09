# Contract: Postman Main Backend Flow

## Artifact

```text
docs/logs/postman/persona-memory-main-flow.postman_collection.json
```

## Required Collection Variables

| Variable | Purpose |
|---|---|
| `baseUrl` | Product API base URL, default `http://127.0.0.1:8787` |
| `workspaceId` | Created workspace id |
| `sourceDocumentId` | Imported source id |
| `targetRoleId` | Target role used for binding/profile/chat |
| `contextRoleId` | Optional context role used for binding |
| `profileBuildRunId` | Started Profile Build run id |
| `personaCommitId` | Active commit id from Profile Preview when available |
| `chatSessionId` | Created Persona Chat session id |

## Required Request Folders

1. System health/readiness.
2. Workspace create/list/get.
3. Source import with Feishu text sample payload.
4. Source speakers and roles/binding.
5. Profile Build start and trace detail.
6. Profile Preview active document read.
7. Persona Chat session start.
8. Trace overview and chat/profile-build trace reads.

## Collection Script Rules

- Tests assert expected status codes.
- Tests store ids into collection variables when present.
- Scripts do not assume a provider build completes synchronously.
- Scripts do not include secrets or fixed local ids.
