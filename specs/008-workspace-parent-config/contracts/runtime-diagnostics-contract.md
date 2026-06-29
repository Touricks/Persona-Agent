# Contract: Runtime Diagnostics

**Feature**: `008-workspace-parent-config`

**Date**: 2026-06-28

## Readiness Diagnostic Contract

Runtime readiness diagnostics SHOULD expose the effective project workspace
state without leaking secrets.

Expected shape under readiness `dependencies`:

```json
{
  "projectWorkspace": {
    "configured": true,
    "status": "ready",
    "workspaceDirectory": "/abs/person-workspace",
    "personDirectory": "/abs/person-workspace/.person",
    "configurationSource": "env",
    "recoverability": "none"
  }
}
```

Allowed `status` values:

- `ready`: effective directory and `.person/` state are usable.
- `not_prepared`: config resolved but `.person/` has not been created yet.
- `invalid`: config or existing filesystem state prevents safe use.

Allowed `recoverability` values:

- `none`
- `fix_config`
- `repair_filesystem`

Invalid diagnostics MAY include a non-secret `errorCode`, such as:

- `empty_path`
- `path_not_directory`
- `path_not_writable`
- `manifest_malformed`
- `manifest_incompatible`

## Startup Diagnostic Contract

API and worker startup logs SHOULD include:

- effective project workspace directory
- effective `.person/` directory
- whether the value came from env or default
- invalid configuration error code when applicable

Startup diagnostics MUST NOT include provider credentials, API keys,
Authorization headers, or full environment dumps.

## Product Runtime Separation

Invalid `.person/` configuration MUST NOT be reported as provider, Redis,
Postgres, or queue failure. Product runtime failures and local project-document
debugging failures remain separate diagnostics.
