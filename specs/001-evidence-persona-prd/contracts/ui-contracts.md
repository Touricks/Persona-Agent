# UI Contracts: Judgment Transfer Console MVP

## Contract Style

UI gates should consume workflow status and DTOs from `packages/contracts`. Page
components should not invent local-only status booleans for product truth.

## Required Screens

### Workspace Setup

Inputs:

- Display name.
- Primary response language.
- Optional self orientation.
- Optional target orientation.
- Optional free-text learning direction.

States:

- Idle.
- Submitting.
- Validation error.
- Created.

MUI requirement:

- Text fields, menus, buttons, alerts, and loading states use MUI components.

### Upload And Timeline Review

Inputs:

- `.txt` upload.

Outputs:

- Upload status.
- Parse status.
- Timeline messages.
- Source speaker list.
- Parse warnings.

States:

- Uploading.
- Normalizing.
- Timeline ready.
- Upload failed.
- Timeline failed.

MUI requirement:

- File upload, progress, warnings, retry action, and timeline review controls use
  MUI components.

### Speaker Binding

Inputs:

- Mapping from source speaker label to `ideal_role`, `user`, or `others`.
- Optional display label.

Rules:

- Transfer answer entry stays locked until `ideal_role` and `user` are bound.
- Binding revisions must warn that cards and answers may need re-checking.

MUI requirement:

- Role menus, confirmation buttons, validation messages, and loading states use
  MUI components.

### Attitude Card Review

Inputs:

- Accept, edit, disable, defer, or re-enable card.

Outputs:

- Card claim.
- Category.
- Support type.
- Evidence spans.
- Confidence or uncertainty display.

Rules:

- Disabled cards are visibly excluded from answer use.

MUI requirement:

- Card actions, edit controls, evidence dialogs/drawers, and status chips use MUI
  components.

### Transfer Answer

Inputs:

- Transfer question text.

Outputs:

- Answer mode.
- Summary.
- Used cards.
- Evidence citations.
- Boundaries.
- Evidence gap when needed.

MUI requirement:

- Question field, submit button, loading state, answer mode indicator, evidence
  panel, and error states use MUI components.

### Correction Guidance

Inputs:

- Dislike feedback type.
- Optional feedback details.

Outputs:

- Feedback event saved state.
- Saved guidance status.
- Active or revoked guidance list.

MUI requirement:

- Feedback type chips or segmented choices, details text area, submit/loading/error
  states, and `/test` revoke controls use MUI components.

### Memory Document Audit (`/test`)

Inputs:

- Select Memory Document version.
- Revoke memory entry.
- Trigger replay-check for a related answer when available.

Outputs:

- Current rendered Memory Document.
- Version history and source patch application.
- Memory entries with kind, status, confidence, source links, `embeddingText`,
  and `graphHints`.
- Patch validation failures.

Rules:

- Standard user frontend does not expose full Memory Document administration.
- `/test` must show whether an entry is active, revoked, or superseded.
- Revoked memory entries must be visibly excluded from later answer influence.
- P0 must label MemoryIndexer as no-op and future-ready rather than active vector
  or graph retrieval.

MUI requirement:

- Version selectors, entry status chips, source-link tables, revoke dialogs,
  replay-check buttons, loading states, and validation-error alerts use MUI
  components.
