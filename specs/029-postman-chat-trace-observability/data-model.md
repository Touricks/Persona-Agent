# Data Model: Postman, Persona Chat Entry, and Local Model Call Traces

## PersonaChatTarget

Read model only. Derived from `workspace_roles`, `persona_heads`, `persona_version_commits`, and `persona_documents` through Profile Preview availability.

| Field | Source | Validation |
|---|---|---|
| `targetRoleId` | `workspace_roles.id` | role must belong to workspace and `profile_class = target` |
| `displayName` | `workspace_roles.display_name` | non-empty |
| `note` | `workspace_roles.note` | string |
| `hasActivePersonaDocument` | active head + document join | boolean |
| `activeCommitId` | `persona_heads.active_commit_id` | present only when available |
| `activeCommitNumber` | `persona_version_commits.commit_number` | present only when available |
| `activeCommitCreatedAt` | `persona_version_commits.created_at` | ISO datetime |

State:

- `unavailable`: target exists but no active PersonaDocument.
- `available`: target has active head and document.
- `session_started`: a durable `persona_chat_sessions` row exists for the selected available target.

## StartPersonaChatSessionRequest

API command payload.

| Field | Required | Validation |
|---|---:|---|
| `targetRoleId` | yes | workspace role id, target only |
| `defaultCommitId` | no | commit must belong to the target; if omitted, API resolves active commit |
| `title` | no | non-empty user-facing title when provided |

Validation:

- Reject context/other roles.
- Reject target roles with no active PersonaDocument.
- Reject commit ids not owned by the selected target.

## StartPersonaChatSessionResponse

API response payload.

| Field | Source |
|---|---|
| `session` | `persona_chat_sessions` contract row |
| `targetRole` | selected target role summary |
| `activeCommitId` | commit used as session default |

## LocalModelCallTraceEntry

Local JSONL debug artifact. Not product truth.

| Field | Required | Notes |
|---|---:|---|
| `timestamp` | yes | ISO datetime |
| `traceVersion` | yes | fixed format version, e.g. `local-model-call-trace.v1` |
| `provider` | yes | current provider boundary, e.g. `responses` |
| `surfaceId` | yes | e.g. `profile.extract.signal.v1` |
| `promptTemplateId` | no | registry prompt id when available |
| `jsonSchemaId` | no | registry schema id when available |
| `modelRef` | yes | endpoint/model ref, never API key |
| `request` | yes | request body sent to provider, including prompt/input |
| `response` | no | parsed body or raw body summary |
| `responseId` | no | provider response id when present |
| `httpStatus` | no | HTTP status when available |
| `providerStatus` | no | provider response status when available |
| `latencyMs` | yes | measured wall-clock latency |
| `outcome` | yes | `succeeded`, `failed`, or `rejected` |
| `error` | no | redacted error string |

Rules:

- Never write `TEXT_API_KEY` or Authorization header.
- Append one line per external provider call.
- Write only when local trace is explicitly enabled.
- Local trace failure is reported to process logs but does not create product memory.

## PostmanBackendFlowCollection

Documentation/test artifact.

Fields:

- Postman collection schema id.
- Collection variables: `baseUrl`, `workspaceId`, `sourceDocumentId`, `targetRoleId`, `contextRoleId`, `profileBuildRunId`, `personaCommitId`, `chatSessionId`.
- Ordered folders: system, workspace, source import, roles/binding, profile build, profile preview, persona chat session, trace.

Rules:

- No real secrets.
- No checked-in runtime-local ids as defaults.
- Test scripts may store response ids into collection/environment variables.
