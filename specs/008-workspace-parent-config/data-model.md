# Data Model: Debug Workspace Directory Configuration

**Feature**: `008-workspace-parent-config`

**Date**: 2026-06-28

## ProjectWorkspaceConfiguration

Resolved local configuration for the `.person/` debug workspace.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `workspaceDirectory` | absolute path string | yes | Effective directory that contains `.person/`. |
| `source` | `"env"` \| `"default"` | yes | Whether the directory came from `PERSONA_PROJECT_WORKSPACE_DIR` or default resolution. |
| `rawValue` | string | no | Original env value when supplied. Must not contain secrets. |
| `repositoryRoot` | absolute path string | yes | Used to resolve relative env values and the default directory. |

Validation:

- If `PERSONA_PROJECT_WORKSPACE_DIR` is absent, resolve to `{repositoryRoot}/tmp/person-workspace`.
- If the env value is absolute, use it after normalization.
- If the env value is relative, resolve it against `repositoryRoot`.
- Reject empty values, paths that resolve to files, paths that cannot be created,
  and paths that are not writable.

## PreparedProjectWorkspace

Filesystem paths prepared for `.person/` project-document debugging.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `rootDir` | absolute path string | yes | Same as `workspaceDirectory`. |
| `personDir` | absolute path string | yes | `{rootDir}/.person`. |
| `documentsDir` | absolute path string | yes | `{rootDir}/.person/documents`. |
| `manifestPath` | absolute path string | yes | `{rootDir}/.person/manifest.json`. |

Rules:

- `rootDir` is created if missing.
- `.person/` and `.person/documents/` are created when project-document writing
  or explicit preparation is requested.
- Existing compatible directories are reused.
- Incompatible or malformed state is reported before new documents are written.

## ProjectWorkspaceManifest

Manifest stored at `.person/manifest.json`.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `manifestKind` | string | yes | Constant: `persona-agent.project-workspace`. |
| `manifestVersion` | number | yes | Initial value: `1`. |
| `workspaceDirectory` | absolute path string | yes | Effective root containing `.person/`. |
| `personDirectory` | absolute path string | yes | Effective `.person/` directory. |
| `configurationSource` | `"env"` \| `"default"` | yes | How the workspace directory was selected. |
| `createdAt` | ISO datetime string | yes | First manifest creation time. |
| `updatedAt` | ISO datetime string | yes | Last manifest update time. |
| `documentCount` | number | yes | Count of project-document metadata records known to the writer. |

Rules:

- The manifest must not contain provider credentials, API keys, Authorization
  headers, or secret environment values.
- A manifest is compatible when `manifestKind`, `manifestVersion`,
  `workspaceDirectory`, and `personDirectory` match expected values.
- A malformed manifest prevents document writes until repaired or removed by
  the user.

## ProjectDocument

One local debug document under `.person/documents/`.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `documentId` | path-safe string | yes | Generated or caller-provided safe id. |
| `documentType` | string | yes | Example: `runtime-state`, `persona-document-debug`, `import-debug`. |
| `createdAt` | ISO datetime string | yes | Write time. |
| `workspaceId` | string | no | Product workspace id when known. |
| `personId` | string | no | Person id when known. |
| `source` | string | no | Human-readable local source or route/job name. |
| `content` | unknown | yes | Redacted JSON-serializable project document content. |

Rules:

- Project documents are local debug artifacts, not formal PRD v8 evidence.
- Project documents are written as complete JSON files to avoid malformed
  partial state.
- Secret-like keys are redacted recursively before writing.

## ProjectWorkspaceReadiness

Operational diagnostic reported by local runtime surfaces.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `configured` | boolean | yes | Whether `PERSONA_PROJECT_WORKSPACE_DIR` was supplied. |
| `status` | `"ready"` \| `"not_prepared"` \| `"invalid"` | yes | Local project workspace state. |
| `workspaceDirectory` | absolute path string | yes | Effective root directory. |
| `personDirectory` | absolute path string | yes | Effective `.person/` directory. |
| `configurationSource` | `"env"` \| `"default"` | yes | Env or default. |
| `errorCode` | string | no | Present for invalid config/state. |
| `recoverability` | `"none"` \| `"fix_config"` \| `"repair_filesystem"` | yes | Maintainer next-action class. |

Rules:

- Readiness diagnostics may include local paths but must not include secret
  environment values.
- Invalid readiness does not imply provider, DB, or Redis readiness failure.
