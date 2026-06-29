# Contract: Project Workspace Files

**Feature**: `008-workspace-parent-config`

**Date**: 2026-06-28

## Configuration Contract

| Variable | Required | Meaning |
|----------|----------|---------|
| `PERSONA_PROJECT_WORKSPACE_DIR` | no | Directory that contains `.person/` for local project-document debugging. |

Resolution rules:

1. If `PERSONA_PROJECT_WORKSPACE_DIR` is absent, use
   `{repositoryRoot}/tmp/person-workspace`.
2. If `PERSONA_PROJECT_WORKSPACE_DIR` is absolute, normalize and use it.
3. If `PERSONA_PROJECT_WORKSPACE_DIR` is relative, resolve it against the
   repository root, not the process working directory.
4. Reject empty values, file paths, non-writable directories, and paths that
   cannot be created.

`PERSONA_LOCAL_WORKSPACE_DIR` remains the existing `.persona/` trace workspace
setting and does not configure `.person/`.

## Directory Contract

When the effective debug workspace is `/abs/person-workspace`, the runtime
creates or reuses:

```text
/abs/person-workspace/
└── .person/
    ├── manifest.json
    └── documents/
        └── {documentId}.json
```

The runtime MUST NOT create `.persona/` as part of this feature.

## Manifest Contract

`.person/manifest.json` MUST be valid JSON with:

- `manifestKind`: `persona-agent.project-workspace`
- `manifestVersion`: `1`
- `workspaceDirectory`
- `personDirectory`
- `configurationSource`
- `createdAt`
- `updatedAt`
- `documentCount`

The writer MUST reject incompatible manifests rather than overwrite them
silently.

## Project Document Contract

Project documents under `.person/documents/` MUST be complete JSON files.

Required fields:

- `documentId`
- `documentType`
- `createdAt`
- `content`

Optional context fields:

- `workspaceId`
- `personId`
- `source`

Project documents MUST NOT contain EvidenceRef, ObservationRecord,
PersonaRepositoryCommit, ProviderTrace, AnswerTrace, or PersonaDocument state
unless that content is explicitly a local debug copy and is labeled as local
debug content. `.person/` files do not become product state by being written.

## Redaction Contract

Before writing manifests or project documents, the writer MUST recursively
redact keys matching secret-like names:

- `authorization`
- `apiKey`, `api_key`, `api-key`
- `token`
- `secret`
- `password`
- provider credential fields

Redaction value: `"[redacted]"`.
