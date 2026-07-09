---
type: fix
scope: web
layers: [web,worker]
status: completed
date: 2026-07-02
---

# Task 052 Summary: Async Failure Visibility And Post-Migration UI Refinements

Date: 2026-07-02

## Scope

Two implementation batches on branch `0630_v10_s2`, both driven by the audit in
`docs/audit/claude/20260702_ui_gap_attribution_report.md` and follow-up user
requirements:

1. Fix B1 + B2 + F1 (async failure visibility and chat reply polling).
2. Three UI refinements: workspace display-name limit, sidebar profile commit
   line, collapse-to-newest + draggable Expand dialog, and user-facing
   terminology cleanup.

## Batch 1: Failure Visibility (B1 + B2 + F1)

- `apps/worker/src/worker-runtime.ts`: BullMQ `failed` listener with
  `onJobExhausted` callback (`handleWorkerJobFailure`, never throws); final
  classified errors wrapped in `WorkerUnrecoverableError` so they fail on the
  first attempt; `exhaustionFailureCode` maps classifications to redacted
  `WORKER_<CLASSIFICATION>` codes.
- `packages/db` `ProfileBuildRepository.markProfileBuildRunFailed`: run
  transitions to `failed` only from `queued`/`running` (idempotent, never
  overwrites completed runs); unfinished steps marked failed; failure code
  merged into result summary.
- `apps/worker` `QueueOutboxRepository.markFailedFinalByJobId`: flips sent
  outbox rows to `failed_final` by deterministic job id so chat
  response-status reports `{status: "failed", failureCode}`.
- `apps/web` Persona Chat: 2-second response-status polling after send
  (mirrors Profile Build polling), auto thread refresh on completion, failed
  chip on failure, `derivePendingPoll` resumes polling after reload/deep link.
- Tests: real-Redis integration tests prove exhaustion fires the callback
  exactly once after three retryable attempts and final errors fail in one
  attempt; DB tests cover transition guards and completed-not-overridden;
  web unit tests cover poll decision helpers.

## Batch 2: UI Refinements

- Workspace display names limited to 1-15 trimmed characters at three layers
  (contracts refine + `workspaceDisplayNameMaxLength`, API 400, input
  maxLength/counter/disabled submit). Data migration
  `packages/db/migrations/0003_workspace_display_name_limit.sql` truncated
  legacy names; executed against the local dev database (0 over-limit rows
  remain).
- `GET /api/workspaces/:workspaceId` now returns optional `activeProfile`
  (`commitNumber`, `targetRoleDisplayName`, `activeHeadCount`); the AppShell
  sidebar shows `Profile commit #N` or `No profile version yet` plus a
  full-name tooltip. The latent double-parse defect (audit C1) in
  `workspace-client.ts` was fixed in passing.
- New shared components `apps/web/src/shell/ExpandableListSection.tsx` and
  `DraggableDialog.tsx` (hand-rolled pointer drag, viewport clamped;
  react-draggable rejected due to React 19 `findDOMNode` removal). Applied to
  six surfaces: Profile Build step timeline (collapses to current step),
  Profile Build scope sources, Profile Preview version timeline, Roles
  processed history (pending queue intentionally not collapsed), Workspace
  Home recent activity, Trace event timeline (selection closes the dialog;
  read-only preserved).
- Copy cleanup: Profile Build target-scope rule sentence removed; Roles
  semantics rewritten in user language; user-facing `PersonaDocument` renamed
  to "Persona profile" / "profile version" (entity name unchanged in
  contracts/persistence).

## Evidence

- `pnpm typecheck`, `pnpm lint`, `git diff --check`: pass.
- `pnpm test`: 299 passed (net +26 versus the pre-audit baseline of 273).
- `pnpm web:hydration-check`: no hydration messages, no page errors.
- Browser verification (Playwright, local dev stack): 15-char input truncation
  with `15/15` counter; sidebar name + commit line; collapsed timeline with
  `7 total` + `Expand all steps`; dialog drag moves precisely and clamps fully
  inside the viewport on a 5000px drag; Trace collapse keeps read-only detail
  panel flow.

## Known Gaps (Documented, Not Fixed)

- Root route `/` remains a pre-auth placeholder (Workbench at `/workbench`).
- Import submit button remains below the long text area.
- Trace Console date formatters still lack `timeZone: "UTC"`.
- No staleness sweeper: with the worker offline, runs/replies stay
  `queued`/`pending` indefinitely.

## Docs Refreshed

See `docs/core/migration/persona_memory_v10_to_core_20260701.md` section 10
for the full list of `docs/core/` files updated in this pass.
