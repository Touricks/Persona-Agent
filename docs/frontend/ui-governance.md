# Frontend UI Governance

Status: draft
Owner: Frontend/Product Owner
Last Updated: 2026-06-20
Applies To: `apps/web`, `packages/ui`
Depends On: `../../PRD.md`, `../contracts/state-machine.md`
Blocks: frontend MVP implementation
Decision State: proposed

The frontend owns the visible Judgment Transfer Console. It should make the product
feel like evidence review and judgment transfer, not a generic chatbox.

## Required Workflow Surfaces

- Workspace setup.
- Source upload.
- Timeline preview.
- Speaker binding.
- Attitude-card review.
- Transfer question entry.
- Transfer answer with answer mode.
- Evidence panel.
- Correction entry.
- `/test` correction guidance manager.
- `/test` Memory Document audit and replay-check view.

## MUI Rule

New or materially changed form surfaces must use Material UI components for:

- Inputs.
- Selects and menus.
- Buttons.
- Loading states.
- Error states.
- Drag-and-drop or transfer/reorder/compare interactions.

## UI Ownership Boundary

Use `apps/web` for:

- Next.js routes.
- Page composition.
- Data fetching.
- Workflow navigation.

Use `packages/ui` for:

- Reusable MUI components.
- Evidence/citation display primitives.
- Card review primitives.
- Correction controls.
- Memory Document audit primitives.

Do not encode workflow truth as local-only UI booleans. Workflow gates should come
from `packages/contracts` statuses.

## User Frontend Vs Test Frontend

The standard user frontend should expose only the guided workflow: learned pattern
summary, transfer answer, evidence boundaries, and dislike feedback. Full
attitude-card audit, correction-guidance management, Memory Document versions,
Memory Entry source links, patch validation failures, and replay checks belong in
`/test`.

Memory Document audit surfaces must use MUI tables, status chips, dialogs,
selectors, alerts, and loading states. Revoked or superseded entries must be
visibly excluded from future answer influence.
