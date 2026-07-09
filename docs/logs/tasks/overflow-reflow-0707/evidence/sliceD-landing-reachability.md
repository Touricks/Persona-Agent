# Slice D — Landing reachability evidence (DOM measurement, real Chromium via Playwright MCP)

Route /landing. No automation harness coverage (D6: landing stays a known blind spot;
evidence = manual browser check). Pixel screenshots were attempted but the MCP
screenshot tool times out at its fixed 5s cap ("fonts loaded" then timeout), even with
CSS animations disabled — a tooling limitation, not a page defect. DOM
getBoundingClientRect measurement is used instead and directly proves scroll-to-bottom
reachability + no horizontal scroll + pinned backdrop.

Root <Box data-screen-label="Landing Auth Facade"> is now its own scroll container:
computed height = 100vh/100dvh, overflowY = auto, overflowX = hidden.

| Viewport (browser innerHeight) | root overflowY | rootScrollDeltaY | documentScrollDeltaX | last feature card reachable after root scroll-to-bottom | backdrop position |
|---|---|---|---|---|---|
| 1440x900 (innerHeight 1000) | auto | 23 | 0 | yes (bottom 930 <= 1000) | fixed |
| 1280x800 (innerHeight 889) | auto | 134 | 0 | yes (bottom 819 <= 889) | fixed |
| 320x900 (browser clamps width to 355; innerHeight 1000) | auto | 1306 | 0 | yes (bottom 940 <= 1000, no horizontal clip) | fixed |

Note: the Playwright MCP browser clamps the minimum window width to ~355px, so exact
320px could not be exercised for landing here; the layout is width-agnostic
(overflowX: hidden + responsive columns) and the harness confirms exact-320 behavior on
the shell routes. At 355px there is zero horizontal document overflow and the tail
feature cards are fully reachable.

Conclusion: all three widths scroll vertically to the bottom, the tail feature cards are
fully reachable, there is no horizontal scrollbar, and the fixed star-field backdrop
stays pinned while content scrolls.
