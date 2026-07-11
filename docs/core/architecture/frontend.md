# Frontend Architecture

Status: Accepted synthesis
Owner: Frontend maintainers
Last Updated: 2026-07-03
Applies To: Next.js App Router, MUI shell, route IA, completed UI migration, and follow-up planning
Depends On: `docs/archive/prompts/07011230-frontend-design/design-prd.md`, implementation task summaries
Blocks: UI route changes that could drift from Product API-backed target state
Decision State: Accepted

## 1. Executive Summary

The frontend is a workspace-first operational workbench. It should feel like a
product tool, not a marketing page. Phase 1 through Phase 7 replaced the P0
workspace surfaces with target-state Observatory-style UI while preserving
Product API, DTO, repository, and Postgres-backed ownership.

## 2. Current Reality

Implemented routes:

| Route | Purpose |
|---|---|
| `/` | No page content — `proxy.ts` verifies the `pm_session` cookie's `jose` signature/expiry (no DB call) and redirects to `/workbench` when valid or `/landing` otherwise. `app/page.tsx` is an unreachable-in-normal-traffic fallback that redirects to `/landing` if middleware is ever bypassed. |
| `/workbench` | Workbench Landing / workspace catalog. |
| `/workspaces/:workspaceId` | Workspace Home / module launcher. |
| `/workspaces/:workspaceId/import` | Source import. |
| `/workspaces/:workspaceId/roles` | Role Registry and speaker binding. |
| `/workspaces/:workspaceId/profile` | Profile split index. |
| `/workspaces/:workspaceId/profile/build` | Profile Build workflow. |
| `/workspaces/:workspaceId/profile/preview` | Active PersonaDocument dashboard. |
| `/workspaces/:workspaceId/chat` | Target role chat entry. |
| `/workspaces/:workspaceId/chat/:sessionId` | Durable Persona Chat session. |
| `/workspaces/:workspaceId/trace` | Trace overview. |
| `/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` | Profile Build trace detail. |
| `/workspaces/:workspaceId/trace/chat/:sessionId` | Chat session trace detail. |
| `/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` | Message trace detail. |

Root compatibility routes `/import`, `/roles`, `/profile`, `/chat`, and `/trace`
render workspace-selection blockers only. They do not host old module page
implementations.

Planned route (accepted 2026-07-07, not yet implemented):
`/workspaces/:workspaceId/transfer` — Transfer stage (export/import persona
memory), plus a Workbench "import workspace from file" entry next to workspace
creation. See `docs/core/product/PRD_transfer.md` and ADR-020.

Current UI stack:

- Next.js App Router.
- React client components for interactive modules.
- MUI components and icons.
- `AppShell` owns workspace navigation. Its sidebar identity card shows the
  workspace name (15-character limit, hover tooltip for the full value) and the
  newest active profile commit (`Profile commit #N` or `No profile version
  yet`), read from the workspace detail endpoint's optional `activeProfile`.
- Same-origin Next proxies call Fastify Product API.

Terminology note: the domain entity remains `PersonaDocument` in contracts and
persistence; user-facing copy renders it as "Persona profile" / "profile
version" as of 2026-07-02.

### 2.1 Shared Collapse/Expand Components (2026-07-02)

`apps/web/src/shell/ExpandableListSection.tsx` and
`apps/web/src/shell/DraggableDialog.tsx` implement the collapse-to-newest
pattern: a section shows only the newest entry plus an `N total` chip; an
Expand button opens a floating dialog with the full list. The dialog is
draggable by its title bar via hand-rolled pointer events (react-draggable is
avoided because it depends on `findDOMNode`, removed in React 19) and is
clamped so the whole window stays inside the viewport (`min(90vw, 760px)` wide,
`85vh` max height). Static-render tests use the `initialExpanded` +
`disablePortalForServerRender` escape hatch.

Applied surfaces:

1. Profile Build Mission Control timeline (collapses to the current step:
   running first, else last finished, else first).
2. Profile Build scope processed sources.
3. Profile Preview version timeline (collapses to the active version; Preview
   and Restore actions work inside the dialog).
4. Roles processed source history. The pending source queue intentionally does
   NOT collapse: it is actionable work that must stay visible.
5. Workspace Home recent activity.
6. Trace Console event timeline (selecting an event inside the dialog closes
   it so the read-only detail panel is visible; category filters stay on the
   page; no write actions inside the dialog).

### 2.2 Persona Chat Reply Polling (2026-07-02)

After sending a message, `PersonaChatPage` polls the response-status endpoint
every 2 seconds (mirroring the Profile Build polling pattern) until the reply
is `completed` (thread auto-refreshes) or `failed` (red status chip with Trace
guidance). `derivePendingPoll` resumes polling after a page reload or deep
link into a session with an in-flight reply; switching sessions or unmounting
cancels the timer. Decision logic lives in
`apps/web/src/chat/persona-chat-client.ts`
(`shouldPollPersonaChatResponse`, `decideChatResponsePollAction`).

### 2.3 Fixed-Viewport Container Invariant (2026-07-07)

`apps/web/app/globals.css` welds the document scroll layer shut
(`html, body { height: 100%; overflow: hidden }`). Every route therefore imports
its overflow into an inner scroll container — **the document never scrolls**.

Invariant (applies to all AppShell routes):

- Long pages wrap their content in `PageScrollShell` (fixed, non-shrinking
  header) plus inner `ScrollFillPane` / `BoundedScrollPane` panes that carry the
  overflow. At `lg`, `PageScrollShell` caps `<main>` and the inner panes scroll;
  at `xs` it reverts to document flow so the page reflows into one column.
- `PageScrollShell` owns page canvas semantics, not `AppShell`: `workspace`
  consumes the real padded main area up to a centered 1800px cap, while
  `bounded` preserves the 1180px reading/detail canvas. Workspace Home, Import,
  Roles, Profile Build, Profile Preview, Persona Chat, and Trace overview use
  `workspace`; Trace detail remains `bounded`. It establishes an inline-size
  container so multi-column content responds to available main width rather than
  the browser `lg` breakpoint. In particular, Chat may render three columns only
  when its core conversation remains at least 480px; otherwise it stacks panels
  and does not show a desktop rail.
- Forbidden: `height: 100%; overflow: hidden` on a container that clips its own
  children without giving an inner scroll layer (self-truncation), and a bare
  `position: sticky` tall column (the detail-column reachability trap — a sticky
  column taller than the viewport can strand its bottom off-screen).
- The primary action stays reachable via the **fixed header**, never by
  forbidding scroll.
- `LandingAuthFacadePage` is the only non-shell route: it must be its own scroll
  container (`height: 100vh` with a `@supports (height: 100dvh)` override plus
  `overflowY: auto`), keeping the fixed star-field backdrop pinned while the
  content scrolls.

The contract is now **per-viewport** (see §6): desktop asserts the document does
not scroll and the primary anchors sit above the fold; the 320px reflow viewport
asserts no horizontal scroll and that critical components stay reachable.

## 3. Migration Result

Completed target-state replacement coverage:

1. Workbench Landing and Workspace Home.
2. Import.
3. Roles / Binding.
4. Profile Build.
5. Profile Preview and restore-head confirmation.
6. Persona Chat and explicit chat transcript import confirmation.
7. Trace overview, Chat Trace detail, Message Trace detail, and Profile Build Trace detail.

The first viewport should always answer:

- which workspace am I in?
- what stage is this module in?
- what should I do next?
- what data backs this state?

## 4. Contracts / Interfaces

UI must read from Product API/Next proxy read models. It must not synthesize:

- workspace identity;
- source state;
- role/profile class;
- binding truth;
- PersonaDocument content;
- PersonaHead active commit;
- chat reply status;
- Trace rows.

## 5. Implementation Slices

Delivered UI migration order:

1. Navigation and shell information hierarchy.
2. Workbench Landing and Workspace Home polish.
3. Import and Roles workflow clarity.
4. Profile Build explainability redesign.
5. Profile Preview dashboard visual system.
6. Chat session and chat import confirmation polish.
7. Trace Console density/readability pass.

## 6. Acceptance Tests

- Browser validation is required for any route/UI/API-backed flow change.
- Free custom text input should appear only where the user is asking or saying
  something to the agent, or where the task explicitly requires source paste.
- Dates must be rendered without hydration mismatch.
- Mobile layouts must keep actions above long content where appropriate.
- Viewport containment is a **per-viewport** contract (see §2.3), enforced by
  `apps/web/scripts/check-viewport-fit.ts`:
  - Desktop (2560×1440 / 1920×1080 / 1440×900 / 1280×800): `documentScrollDeltaY ≤ 1` and
    `documentScrollDeltaX ≤ 1`; per-route skeleton anchors sit above the fold;
    under `PERSONA_CHECK_MAIN_SCROLL=1`, `mainScrollDeltaY ≤ 1` (inner panes
    scroll, `<main>` does not). Workspace-canvas routes must expose
    `data-page-width-mode="workspace"`, occupy the main width up to 1800px, and
    remain centered beyond that cap.
  - 320px reflow: `documentScrollDeltaX ≤ 1` and every per-route critical
    component scrolls into view without horizontal clipping (vertical document
    scroll is expected and allowed here). This supersedes the earlier
    single "the document never scrolls vertically" negation.

## 7. Remaining P1 Follow-ups

- Move the Import submit button above the long text area (smoke item SM-2 is
  currently violated; see `docs/audit/claude/20260702_ui_gap_attribution_report.md` F3).
- Add `timeZone: "UTC"` to the three Trace Console date formatters to close the
  documented hydration-mismatch risk (same report, F4).
- Whether `/workspaces` becomes an alias for `/`.
- Dedicated Persona Agent card/read model only if future product scope needs it.
- Chat role-list filtering hardening before richer role-resolution UX.
- Raw backend id polish in secondary audit/detail surfaces.
- Full repeatable Playwright E2E workflow script.

## 8. Related Docs

- `docs/archive/prompts/07011230-frontend-design/design-prd.md`
- `docs/audit/ui-migration-evidence-pack.md`
- `docs/audit/ui-migration-phase-plan.md`
- `docs/logs/task_summary/037-profile-preview-dashboard.md`
- `docs/logs/task_summary/041-chat-session-message-api.md`
- `docs/logs/task_summary/044-chat-transcript-import-runtime-ui.md`
- `docs/logs/task_summary/045-ui-migration-phase1-workspace-home.md` through `docs/logs/task_summary/051-ui-migration-phase7-qa-evidence.md`
