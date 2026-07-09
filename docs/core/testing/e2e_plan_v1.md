# E2E And Browser Plan

Status: Accepted synthesis
Owner: QA and frontend maintainers
Last Updated: 2026-07-02
Applies To: UI migration and demo readiness
Depends On: `docs/core/testing/test_strategy_v1.md`
Blocks: UI migration done claims
Decision State: Accepted

## 1. Primary E2E Journey

```text
Open Workbench
-> create/open workspace
-> import source
-> bind speakers in Roles
-> run Profile Build
-> inspect Profile Preview
-> restore historical version when fixture/API state exists
-> start Chat
-> send message
-> inspect Trace
-> explicitly import chat transcript
```

## 2. Browser Evidence To Record

For click/API failures record:

- opened URL;
- action;
- expected result;
- actual visible result;
- console errors;
- network path and status;
- Product API direct evidence when needed.

## 3. UI Migration Smoke Set

- Workbench Landing renders workspace catalog and create/delete actions; the
  create/rename inputs enforce the 15-character name limit with a counter, and
  a 16-character name is rejected by the API with a 400 envelope.
- Import keeps upload/submit controls above raw text area. (Known gap: the
  submit button currently renders below the text area; see
  `docs/audit/claude/20260702_ui_gap_attribution_report.md` F3.)
- Roles shows pending and processed sources separately; the pending queue stays
  fully visible while processed history collapses to the newest source with an
  Expand dialog.
- Profile Build shows meaningful seven-step and five-domain progress; the
  timeline collapses to the current step by default and the Expand dialog shows
  all seven steps; a permanently failed run shows the "Build failed" state.
- Profile Preview renders five dashboard areas and commit metadata; the version
  timeline collapses to the active version and Preview/Restore actions work
  inside the Expand dialog.
- Chat renders active target roles, session detail, durable replies, and import
  confirmation; after sending, the reply status chip updates from pending to
  completed/failed via 2-second polling without a manual refresh.
- Trace renders read-only overview, Profile Build trace detail, Chat trace
  detail, and Message trace detail without write actions; the event timeline
  collapses to the newest event, the Expand dialog contains no write actions,
  and selecting an event closes the dialog.
- The sidebar identity card shows the workspace name (tooltip for full value)
  and `Profile commit #N` or `No profile version yet`.
- Expand dialogs are draggable by the title bar and stay fully inside the
  browser viewport when dragged.

## 4. Known Non-Blocking Dev Noise

The local Next dev server may report `favicon.ico` 404 until a favicon asset is
added. Treat it separately from Product API, route, hydration, or UI logic errors.

## 5. Latest Evidence

Phase 7 completed an in-app browser smoke and API verification for the P0 route
set. See `docs/audit/ui-migration-evidence-pack.md`.

There is no full repeatable Playwright E2E workflow script yet. The current
repeatable browser script is `npx -y pnpm@9.15.4 web:hydration-check`; the
evidence pack includes the recommended manual smoke checklist until the E2E
script exists.
