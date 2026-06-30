# Data Model: Role Registry and Per-Source Speaker Binding

## WorkspaceRole

- `id`: repository-generated role id.
- `workspaceId`: workspace tenant boundary.
- `displayName`: user-confirmed role display name.
- `aliases`: user-confirmed aliases for cross-source matching.
- `profileClass`: `target`, `context`, or `other`.
- `createdAt`: DB timestamp.
- `updatedAt`: DB timestamp.

## SourceSpeaker

- `id`: source speaker id from Task 8 import.
- `workspaceId`: workspace tenant boundary.
- `sourceDocumentId`: source document boundary.
- `sourceSpeakerLabel`: document-local speaker label.
- `sampleText`: first source speaker sample.
- `messageCount`: canonical message count for this source speaker.
- `createdAt`: DB timestamp.

## SpeakerRoleBinding

- `id`: repository-generated binding id.
- `workspaceId`: workspace tenant boundary.
- `sourceDocumentId`: source document boundary.
- `sourceSpeakerId`: source speaker id.
- `workspaceRoleId`: optional role id for `bind_existing` or `create_new`.
- `action`: `bind_existing`, `create_new`, `unknown`, or `ignore`.
- `status`: `suggested`, `confirmed`, or `rejected`.
- `confirmedByUser`: true for user-confirmed Task 9 operations.
- `updatedAt`: DB timestamp.

## ConfirmSpeakerBindingRequest

- `sourceSpeakerId`: source speaker being bound.
- `action`: binding action.
- `workspaceRoleId`: required for `bind_existing`.
- `newRole`: required for `create_new`, containing display name, aliases, and profile class.

## Boundary Rules

- Role profile class is user/policy-owned and not a model-authored identity fact.
- Binding is source-level and does not write PersonaDocument memory.
- `unknown` and `ignore` bindings intentionally have no workspace role id.
- Rebinding updates the current confirmed binding for the same source speaker so the DB invariant keeps one confirmed row.
