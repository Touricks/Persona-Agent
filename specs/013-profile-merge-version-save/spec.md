# Feature Specification: Profile Merge and PersonaDocument Version Save

**Feature Branch**: `013-profile-merge-version-save`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 13: implement backend-owned PersonaDocument version save transaction from contracts, persistence, and versioning architecture docs.

## User Scenarios & Testing

### User Story 1 - Save a Changed PersonaDocument Version (Priority: P1)

The profile build workflow can persist a valid changed PersonaDocument for a target role as an immutable commit and move the active head in one transaction.

**Independent Test**: DB repository test saves a PersonaDocument for a target role and verifies commit number, document row, profile blocks, head pointer, audit row, run status, and workflow summaries.

### User Story 2 - Preserve Head on Transaction Failure (Priority: P1)

Invalid target roles or invalid documents must not move the active head or create partial version rows.

**Independent Test**: DB repository test rejects a context-role version save and verifies no commit/document/head rows were created.

## Requirements

- **FR-001**: Contracts MUST expose a save-version request/result DTO for backend workflow use.
- **FR-002**: Repository MUST validate target role is `target`.
- **FR-003**: Repository MUST validate the PersonaDocument matches workspace, target role, and generated commit id.
- **FR-004**: Repository MUST allocate monotonic `commit_number` per `(workspace_id, target_role_id)`.
- **FR-005**: Repository MUST insert `persona_version_commits`, `persona_documents`, `persona_profile_blocks`, `persona_heads`, and `persona_head_move_audits` in one transaction.
- **FR-006**: Repository MUST update profile build step/toolcall summaries and completed run status only after version rows are written.
- **FR-007**: No-change duplicate document hashes MUST avoid creating a new commit.

## Success Criteria

- **SC-001**: `pnpm contracts:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Scans show only the version-save repository writes to PersonaDocument/commit/head tables.
