# Slice B — Trace overview reachability evidence (DOM measurement)

Workspace: workspace_45c6b236-2b91-4199-89e9-2815b5d30ee7, route /trace
Screenshots via MCP timed out at the 5s tool cap (star-field animations); DOM
getBoundingClientRect measurement is used instead — it directly proves the PRD §6
risk item ("真判 rect 入视口", not a pixel screenshot).

## BEFORE (bare sticky detail column, main is the scroll layer)
- detail drawer computed: position = sticky, top = 24px
- detail pane overflowY = visible (no own scroll; overflow escapes to <main>)
- testids trace-console-title / trace-detail-pane / trace-timeline-pane: absent

## AFTER (PageScrollShell + ScrollFillPane)
### 1280x800 (innerHeight 889)
- documentScrollDeltaY = 0, documentScrollDeltaX = 0, mainScrollDeltaY = 0
- trace-console-title first-screen visible = true
- trace-detail-pane overflowY = auto (pane is the scroll layer), detail drawer position = static (sticky removed)

### Forced overflow (innerHeight 622) — proves independent pane scroll
- detailPaneScrollDeltaY = 51 (pane has internal scroll)
- detail drawer bottom before pane scroll = 637 (below pane bottom 586 → clipped)
- after detailPane.scrollTop = scrollHeight: detail bottom = 586 = paneBottom → reachable = true
- main.scrollTop = 0 and document.scrollTop = 0 throughout (doc/main never scroll)

Conclusion: overflow is imported into the inner ScrollFillPane; the detail bottom is
reachable by scrolling the pane while document and <main> stay fixed (fixed-viewport
containment invariant satisfied). The sticky trap is removed.
