# Research: Debug Workspace Directory Configuration

**Feature**: `008-workspace-parent-config`

**Date**: 2026-06-28

## Decision: Use `PERSONA_PROJECT_WORKSPACE_DIR` for `.person/`

**Rationale**: The repository already uses `PERSONA_LOCAL_WORKSPACE_DIR` for
the `.persona/` local trace workspace. Reusing that variable would blur two
different local surfaces: model/dialogue trace versus project-document debug
files. `PERSONA_PROJECT_WORKSPACE_DIR` names the new intent directly and keeps
backward compatibility with the existing trace feature.

**Alternatives considered**:

- Reuse `PERSONA_LOCAL_WORKSPACE_DIR`: rejected because it already controls
  `.persona/` and is only required when local trace is enabled.
- Use `PERSONA_PERSON_WORKSPACE_DIR`: rejected because it reads awkwardly and
  does not communicate project-document ownership.
- Require only a default directory: rejected because the user explicitly wants a
  `.env` option for debugging.

## Decision: Default to `tmp/person-workspace` under the repository root

**Rationale**: The default should be easy to inspect and easy to delete during
local debugging. A repository-local `tmp/person-workspace` directory avoids
writing hidden documents into package subdirectories when services start from
`apps/api` or `apps/worker`.

**Alternatives considered**:

- Process current working directory: rejected because screen/dev runners may
  start in different app directories.
- User home directory: rejected because it is harder to associate files with the
  checkout and easier to forget during cleanup.
- System temp directory: rejected because files may be removed unexpectedly and
  are harder to inspect repeatedly.

## Decision: Allow absolute paths and repo-root-relative paths

**Rationale**: Absolute paths are unambiguous for user-controlled locations.
Repo-root-relative values are convenient in `.env.local`, but must be resolved
against the repository root rather than the process working directory to avoid
API/worker drift.

**Alternatives considered**:

- Require absolute paths only: rejected because it makes local `.env` examples
  more cumbersome and less approachable for debugging.
- Resolve relative paths against `process.cwd()`: rejected because services can
  start from nested directories.

## Decision: Add `packages/local-workspace`

**Rationale**: `.person/` filesystem behavior is a reusable local runtime
boundary. A dedicated package can own config resolution, path safety, manifest
compatibility, project-document writes, redaction, and readiness profile
generation without making API routes, worker jobs, or `packages/local-trace`
responsible for a second directory contract.

**Alternatives considered**:

- Extend `packages/local-trace`: rejected because `.persona/` trace and
  `.person/` project documents have different ownership and lifecycle semantics.
- Put helpers only in `apps/api`: rejected because worker/runtime startup should
  resolve the same effective workspace when it needs local project documents.
- Put helpers in `packages/persona-core`: rejected because persona-core should
  remain evidence and policy logic, not local filesystem debug plumbing.

## Decision: Manifest-gated reuse for existing `.person/`

**Rationale**: Debug directories are long-lived and may outlive a process.
Existing `.person/` directories should be reused when compatible, but malformed
or incompatible state should be reported instead of being overwritten or
silently adopted.

**Alternatives considered**:

- Always overwrite `.person/`: rejected because it can delete useful debugging
  documents.
- Always accept existing `.person/`: rejected because unrelated files could be
  misread as Persona Agent debug artifacts.

## Decision: Surface effective workspace in readiness diagnostics

**Rationale**: The user wants the setting for debugging. `/ready` and startup
logs are already operational surfaces where maintainers check local runtime
state. Reporting the resolved `.person/` directory there lets users verify the
configuration without triggering provider-backed behavior.

**Alternatives considered**:

- Only document the path in README: rejected because it does not prove what the
  running process actually resolved.
- Add frontend settings UI: rejected because this feature is local `.env`
  configuration, not product UI.

## Decision: No provider health requirement for this slice

**Rationale**: The feature does not alter provider calls, prompts, schemas, or
model outputs. Provider availability remains required if implementation later
touches provider-backed code, but the planned filesystem/config slice can be
implemented and validated without calling external models.

**Alternatives considered**:

- Always require `pnpm check:provider`: rejected for this slice because it would
  block local filesystem work unrelated to provider availability.
