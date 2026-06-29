# Feature Specification: Debug Workspace Directory Configuration

**Feature Branch**: `0628_langchain_migration`

**Created**: 2026-06-28

**Status**: Draft

**Input**: User description: "Add a `.env` configuration option so users can choose the local workspace directory that contains `.person/`. The purpose is debugging: project documents for the current local workspace should be written under `.person/` at that configured workspace address."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Configure Debug Workspace Address (Priority: P1)

As a local Persona Agent user or maintainer, I can set the local debug workspace directory before starting the system so I know exactly where `.person/` project documents will be written.

**Why this priority**: The feature exists to make debugging easier. Users should not need to infer where project documents are stored from process working directories, generated paths, or hidden runtime defaults.

**Independent Test**: Set a custom workspace directory in local environment configuration, start the system, trigger a project-document write path, and verify that `.person/` is created directly under the configured workspace directory.

**Acceptance Scenarios**:

1. **Given** a valid custom debug workspace directory is configured, **When** project documents are saved, **Then** they are written under `{configuredWorkspace}/.person/`.
2. **Given** no custom debug workspace directory is configured, **When** project documents are saved, **Then** they are written under the documented default debug workspace directory.
3. **Given** the configured debug workspace directory is unavailable or not writable, **When** project document writing is requested, **Then** the system reports a clear configuration error and does not create partial `.person/` files.

---

### User Story 2 - Inspect `.person/` Project Documents (Priority: P2)

As a maintainer debugging local behavior, I can inspect `.person/` inside the configured workspace directory and find the project documents and manifest for the current local run.

**Why this priority**: The debugging value comes from predictable, inspectable files. `.person/` should be a stable local surface for project documents without mixing them with provider credentials or unrelated trace data.

**Independent Test**: Run a supported local project-document write, open `{configuredWorkspace}/.person/`, and verify that the manifest and written document artifacts are present and do not contain secrets.

**Acceptance Scenarios**:

1. **Given** the configured debug workspace directory exists, **When** the first project document is saved, **Then** `.person/` and its manifest are created if absent.
2. **Given** project documents are saved more than once, **When** `.person/` is inspected, **Then** documents remain grouped under the configured workspace and previous valid documents are not overwritten unexpectedly.
3. **Given** local provider or environment secrets are configured, **When** `.person/` files are inspected, **Then** API keys, authorization headers, provider credentials, and secret environment values are absent.

---

### User Story 3 - Keep Debug Files Separate From Product Evidence (Priority: P3)

As a maintainer, I can use `.person/` for debugging without changing PRD v8 evidence, provider trace, answer trace, or commit semantics.

**Why this priority**: `.person/` is a local project-document/debug surface. It must not become a second source of truth for canonical evidence or committed persona memory.

**Independent Test**: Enable the configured debug workspace and run an existing evidence or answer flow, then verify that normal product persistence and trace behavior still work and `.person/` remains a local file copy only.

**Acceptance Scenarios**:

1. **Given** `.person/` project documents exist, **When** persona evidence, answer, or commit flows run, **Then** formal product behavior still depends on existing validated runtime data rather than raw `.person/` files.
2. **Given** the existing `.persona/` local developer trace area is enabled, **When** project documents are saved, **Then** `.person/` project documents and `.persona/` model/dialogue trace files remain separate.
3. **Given** local debug document writing is disabled or invalid, **When** normal product API behavior does not require debug documents, **Then** product behavior is not replaced by hardcoded or mock local files.

### Edge Cases

- The configured workspace directory is missing, relative, points to a file, is not writable, or cannot be created.
- The configured workspace directory already contains `.person/` from a previous run.
- The configured workspace directory changes between runs.
- The configured path contains characters that require normalization or could be interpreted as path traversal.
- Two local processes write project documents to the same configured `.person/` directory.
- `.person/` exists but its manifest is malformed, missing, or belongs to an incompatible local run.
- Existing `.persona/` local trace artifacts are present in the same configured workspace directory.
- Project documents contain private conversation content and must not expose provider credentials or secret configuration values.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST provide a local environment configuration option that sets the debug workspace directory containing `.person/`.
- **FR-002**: System MUST use a documented default debug workspace directory when the user has not set the configuration option.
- **FR-003**: System MUST resolve the effective debug workspace directory before project-document writing begins.
- **FR-004**: System MUST validate the effective debug workspace directory, including absolute path handling, directory type, creatability, writability, and local path safety.
- **FR-005**: System MUST create `.person/` directly under the effective debug workspace directory when project-document writing needs it.
- **FR-006**: System MUST store local project documents for debugging under `{effectiveDebugWorkspace}/.person/`.
- **FR-007**: System MUST write or maintain a `.person/` manifest that identifies the effective debug workspace directory, creation time, current configuration source, and document area ownership.
- **FR-008**: System MUST reuse an existing `.person/` directory only when its manifest is compatible with the effective debug workspace directory and expected document area ownership.
- **FR-009**: System MUST reject or report malformed or incompatible `.person/` state rather than silently overwrite, merge, or adopt unrelated files.
- **FR-010**: System MUST ensure invalid debug workspace configuration or project-document write failures surface as clear diagnostics and do not leave malformed `.person/` state.
- **FR-011**: System MUST NOT store API keys, authorization headers, provider credentials, or secret environment values in `.person/` project documents or manifests.
- **FR-012**: System MUST keep `.person/` project documents distinct from the existing `.persona/` local developer trace area unless a later specification explicitly consolidates them.
- **FR-013**: System MUST NOT treat files under `.person/` as formal persona evidence, observations, commits, ProviderTrace, AnswerTrace, or PersonaDocument state unless they pass existing PRD v8 import, validation, and commit workflows.
- **FR-014**: System MUST report the effective debug workspace directory in a place maintainers can inspect during local operation.
- **FR-015**: Tests MUST prove custom configured directory selection, default directory selection, path validation, `.person/` creation, manifest compatibility, malformed-state rejection, secret exclusion, and separation from `.persona/` trace behavior.

### Key Entities *(include if feature involves data)*

- **Debug Workspace Directory**: The configured or default local directory that contains `.person/` for debugging.
- **`.person/` Project Document Area**: The hidden directory under the debug workspace that stores local project documents and manifest data for inspection.
- **Project Document**: A local file artifact saved for debugging or inspection, distinct from formal evidence or committed persona memory until imported and validated.
- **Project Document Manifest**: A `.person/` record that identifies the debug workspace path, creation time, configuration source, ownership, and compatibility expectations.
- **Workspace Directory Configuration**: The local runtime setting that resolves the effective debug workspace directory.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of project-document writes with a valid custom debug workspace directory create or update files under `{configuredWorkspace}/.person/`.
- **SC-002**: 100% of project-document writes without a custom configuration use the documented default debug workspace directory.
- **SC-003**: Invalid debug workspace configurations fail before any partial or malformed `.person/` document state is created.
- **SC-004**: Existing compatible `.person/` directories are reused without deleting valid project documents in 100% of restart scenarios.
- **SC-005**: Malformed or incompatible `.person/` directories are reported in 100% of tested conflict cases.
- **SC-006**: Secret scans of generated `.person/` manifests and project document fixtures contain no API keys, authorization headers, provider credentials, or secret environment values.
- **SC-007**: A maintainer can identify the effective debug workspace directory and open its `.person/` document area in under 2 minutes from documented local operation output.

## Assumptions

- The configuration surface is local environment configuration; browser directory selection is out of scope for this feature.
- The hidden directory name is exactly `.person/`, as requested, and is distinct from the existing `.persona/` local developer trace workspace introduced for model/dialogue debugging.
- `.person/` is a local debugging/project-document surface and does not replace PRD v8 source of truth for canonical evidence, ProviderTrace, AnswerTrace, PersonaRepositoryCommit, or PersonaDocument persistence.
- The initial feature targets local development and self-hosted operation on trusted user-controlled filesystem paths.
- Existing PRD v8 evidence, answer, commit, export, purge, and retention expectations remain authoritative.
