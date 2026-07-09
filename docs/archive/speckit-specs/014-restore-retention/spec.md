# Feature Specification: Restore and Retention

**Feature Branch**: `014-restore-retention`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 14: restore active heads and apply source retention after successful version save.

## User Scenarios & Testing

### User Story 1 - Restore Existing Persona Version (Priority: P1)

The repository can move a target role's active head to an existing commit and write a head movement audit without creating a new commit/document.

### User Story 2 - Apply Source Retention After Merge (Priority: P1)

After a successful merge, sources with `discard_after_successful_merge` can be marked discarded and canonical messages redacted without breaking saved PersonaDocuments.

## Requirements

- **FR-001**: Contracts MUST expose restore request/result and retention cleanup result DTOs.
- **FR-002**: Restore MUST validate the commit belongs to the same workspace and target role.
- **FR-003**: Restore MUST upsert/move `persona_heads.active_commit_id` and insert `persona_head_move_audits(reason='restore')`.
- **FR-004**: Restore MUST NOT create PersonaVersionCommit or PersonaDocument rows.
- **FR-005**: Retention cleanup MUST update eligible source documents to `discarded` and redact/delete canonical message text for discard policy.
- **FR-006**: Retention cleanup MUST NOT delete PersonaDocument/version rows.

## Success Criteria

- **SC-001**: `pnpm contracts:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Scans show restore has no commit/document inserts and retention does not touch PersonaDocument rows.
