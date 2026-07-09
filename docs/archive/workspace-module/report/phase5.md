# Task 026 Report: Workbench Landing Hydration Infrastructure

Date: 2026-06-30

## Summary

- Fixed the Next.js App Router + MUI/Emotion provider ownership for `/`.
- Added the official MUI App Router cache provider for Next.js 16.
- Moved shell theme ownership out of `AppShell` and into one root client provider boundary.
- Added a browser hydration check that fails on React hydration mismatch console/page errors.
- Kept workspace APIs, backend services, and bulk delete behavior unchanged.

## Root Layout And Provider Changes

- `apps/web/app/layout.tsx` now renders:

```tsx
<html lang="en" suppressHydrationWarning>
  <body>
    <AppProviders>{children}</AppProviders>
  </body>
</html>
```

- `apps/web/app/providers.tsx` is a client provider boundary that owns:
  - `AppRouterCacheProvider` from `@mui/material-nextjs/v16-appRouter`;
  - one shell `ThemeProvider`;
  - `CssBaseline`;
  - page children.
- The provider boundary is client-side so Next.js does not serialize the MUI theme object, which contains functions.

## AppShell Provider Changes

- Removed nested `ThemeProvider` from `apps/web/src/shell/AppShell.tsx`.
- `AppShell` now renders only the shared frame and assumes the root provider supplies the theme.
- This avoids recreating MUI/Emotion provider infrastructure inside arbitrary client shell components.

## Date And Deterministic Rendering Changes

- No date formatter was introduced.
- Workbench Landing already renders `createdAt`, `updatedAt`, and `lastActivityAt` as raw ISO strings from the API state, which are stable across server and initial client render.
- Root Workbench Landing render does not call `Date.now()`, `new Date()`, `Math.random()`, `crypto.randomUUID()`, `localStorage`, or `sessionStorage`.

## AppRouterCacheProvider Status

- Installed `@mui/material-nextjs@9.1.1`.
- Installed direct `@emotion/cache`.
- Used `@mui/material-nextjs/v16-appRouter`, matching the local Next.js 16 runtime.
- Added a hydration check that verifies Emotion style tags are not inserted into `body`.

## suppressHydrationWarning Status

- Added `suppressHydrationWarning` only on `<html>`.
- Reason: the observed `data-immersive-translate-page-theme="light"` attribute is injected by a browser extension on `<html>`, not by app state.
- This is not used to hide MUI/Emotion bugs; the no-extension browser check passes with zero hydration mismatch messages and zero body-inserted Emotion style tags.

## Tests Run And Results

- `node -v`: `v25.9.0`.
- `pnpm -v`: `11.7.0`.
- `pnpm typecheck`: blocked by repo engine gate because global pnpm is `11.7.0` and the repo requires `>=9.15.4 <10`.
- `pnpm test`: blocked by the same global pnpm engine mismatch.
- `pnpm lint`: blocked by the same global pnpm engine mismatch.
- `npx -y pnpm@9.15.4 typecheck`: passed.
- `npx -y pnpm@9.15.4 test`: passed, 20 files and 118 tests.
- `npx -y pnpm@9.15.4 lint`: passed.
- `npx -y pnpm@9.15.4 web:check`: passed.
- `npx -y pnpm@9.15.4 web:hydration-check`: passed.
- `PERSONA_SIMULATE_HTML_EXTENSION_ATTR=1 npx -y pnpm@9.15.4 web:hydration-check`: passed.
- `git diff --check`: passed.

No-extension hydration check evidence:

```json
{
  "bodyEmotionStyleCount": 0,
  "headEmotionStyleCount": 81,
  "htmlExtensionAttribute": null,
  "hydrationMessages": [],
  "pageErrors": [],
  "simulatedHtmlExtensionAttribute": false
}
```

Simulated extension hydration check evidence:

```json
{
  "bodyEmotionStyleCount": 0,
  "headEmotionStyleCount": 81,
  "htmlExtensionAttribute": "light",
  "hydrationMessages": [],
  "pageErrors": [],
  "simulatedHtmlExtensionAttribute": true
}
```

## Manual Smoke Result

- API was already running on `127.0.0.1:8897`.
- Web was already running on `127.0.0.1:3000`.
- Opened `/` in a no-extension headless Chromium browser through `web:hydration-check`.
- Confirmed no hydration errors containing `Hydration failed` or `server rendered HTML didn't match the client`.
- Confirmed MUI styles were in `head` and no Emotion style tag was inserted in `body`.
- Simulated the immersive-translate html attribute before hydration and confirmed no hydration/page errors.
- Created three workspaces from `/`.
- Selected two workspaces and confirmed Delete selected.
- Verified the selected workspaces disappeared and cleaned up the remaining smoke workspace.

## Remaining Risks

- The normal user browser may still have extension-mutated `<html>` attributes. This phase narrows suppression to `<html>` for that case.
- The global `pnpm` command remains unusable for this repo until local/global pnpm is aligned with `>=9.15.4 <10`.
- Manual normal-browser extension verification depends on the user's browser extension state; automated proof covers both no-extension Chromium and a pre-hydration simulated html extension attribute.
