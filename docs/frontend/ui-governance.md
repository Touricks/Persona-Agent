# Frontend UI Governance

Status: active
Owner: Frontend/Product Owner
Last Updated: 2026-06-27
Applies To: `apps/web`, `packages/ui`
Depends On: `../prd/PRD_v8.md`
Decision State: accepted

The frontend should expose v8 persona memory workflows as evidence review and
audit tools, not as a generic chat or report generator.

## Required Standard

New or materially changed form surfaces must use Material UI components for
inputs, selects, menus, buttons, loading states, error states, drawers, dialogs,
tables, and chips.

Workflows that transfer, reorder, or compare items must use MUI-compatible
drag-and-drop or keyboard-accessible alternatives.

## v8 Surface Direction

The next UI surfaces should be rebuilt around:

- Import quality review.
- Person registry and speaker-to-person binding.
- Analysis lens selection.
- Evidence window audit.
- Observation validation audit.
- Persona profile, evidence drawer, version history, and answer trace.

No removed v0 workflow should be reintroduced unless a later spec explicitly
places it under P1/P2 or an experimental path.
