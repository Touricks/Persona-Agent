# UI Finetune Report - Slices A-E

Date: 2026-07-02

Scope: implemented the full `ui-finetune` pass from `spec.md` across AppShell, Roles, Chat, Profile Build, Profile Preview, Trace detail, Workbench, and Workspace Home.

## Provider Gate

- Standard: inspect active provider settings and verify the configured external model endpoint before implementation.
- Command: `npx -y pnpm@9.15.4 local:provider:check`
- Output excerpt: `provider_http=200`, `provider_status=completed`, `provider_response_id=present`, `provider_output_text_length=2`.

## Slice A - Shell Viewport Frame

- Standard: browser document must not be the vertical or horizontal scroll surface at `1440x900`, `1280x800`, or mobile horizontal checks.
- Command: `PERSONA_CHECK_MAIN_SCROLL=1 ... pnpm --filter @persona-memory/web viewport:check`
- Output excerpt: `checked: 30`, `failures: 0`. All measured desktop routes reported `documentScrollDeltaX: 0`, `documentScrollDeltaY: 0`, and `mainScrollDeltaY: 0`.
- Implementation evidence: `apps/web/app/globals.css`, `apps/web/src/shell/AppShell.tsx`, `apps/web/scripts/check-viewport-fit.ts`, `apps/web/package.json`.

## Slice B - Roles / Binding

- Standard: target/context people and speaker decisions must be bounded internal panels; role cards must be compact and move edit behind `Role actions`.
- Command: `PERSONA_CHECK_MAIN_SCROLL=1 ... pnpm --filter @persona-memory/web viewport:check`
- Output excerpt: `roles` passed at `1440x900`, `1280x800`, and `390x844` with zero document overflow; desktop shell-main overflow was also zero.
- Test evidence: `npx -y pnpm@9.15.4 exec vitest run apps/web --passWithNoTests` passed `24` files and `120` tests.
- Assertion change: `RoleRegistryPage.test.tsx` now expects the compact `Role actions` menu and no direct `createdAt`/`updatedAt` card labels because D3 explicitly removes those fields from role cards.

## Slice C - Chat

- Standard: chat uses a fixed-height three-column frame; contacts, message timeline, and memory context scroll internally; composer remains visible.
- Command: `PERSONA_CHECK_MAIN_SCROLL=1 ... pnpm --filter @persona-memory/web viewport:check`
- Output excerpt: `chat` passed at both desktop baselines with `mainScrollDeltaY: 0`; mobile horizontal overflow also passed.
- Implementation evidence: `apps/web/src/chat/PersonaChatPage.tsx`. No chat client, worker, API route, or contract files were edited for this slice.

## Slice D - Profile Pages

- Standard: Profile Build and Profile Preview long lists use bounded panels or `ExpandableListSection`; Profile Preview still does not render raw source text.
- Command: `PERSONA_CHECK_MAIN_SCROLL=1 ... pnpm --filter @persona-memory/web viewport:check`
- Output excerpt: `profile-build` and `profile-preview` passed all checked viewports with zero document overflow and zero desktop shell-main overflow.
- Implementation evidence: `apps/web/src/profile/ProfileBuildPage.tsx`, `apps/web/src/profile/ProfilePreviewPage.tsx`.

## Slice E - Trace / Workbench

- Standard: Trace detail variable evidence and Workbench catalog content must not grow the browser document or shell main surface.
- Command: `PERSONA_CHECK_MAIN_SCROLL=1 ... pnpm --filter @persona-memory/web viewport:check`
- Output excerpt: `workbench`, `workspace-home`, `trace`, `trace-chat-session`, `trace-chat-message`, and `trace-profile-build` all passed. The strict rerun reported `checked: 30`, `failures: 0`.
- Implementation evidence: `apps/web/src/trace/TraceConsoleChatDetailView.tsx`, `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx`, `apps/web/src/workspaces/WorkbenchLandingPage.tsx`, `apps/web/src/workspaces/WorkspaceControlPage.tsx`.

## Global Invariants

- Zero window scroll: satisfied. Strict viewport check passed with `failures: 0`.
- Zero horizontal scroll: satisfied. All checked routes reported `documentScrollDeltaX: 0`.
- No new free text inputs: satisfied for this UI patch. No new `TextField` or custom free-input workflow was added; the marker scan only found existing chat input placeholders.
- Trace read-only and ordinary chat write paths: satisfied for this UI patch. Changes are view/layout files only; no Trace client, Persona Chat client, API route, worker, or repository write path was edited.
- Screen-to-contract matrix: no UI-owned product state was added. No update required.
- Postman: not run because no Product API, Next proxy, or API-backed workflow behavior changed; this was a layout-only UI pass.
- Module README discipline: `apps/web/README.md` was updated for the viewport script, bounded panels, internal scroll behavior, and consumers.
- Current worktree contract invariant: not satisfied globally because unrelated non-UI diffs are present in `packages/contracts/src/chat.ts`, `packages/contracts/src/contracts.test.ts`, `packages/deepagent-runtime/src/index.ts`, and `packages/provider-surface/src/index.ts`. They were left untouched by this UI pass.

## Regression Tail

- Command: `npx -y pnpm@9.15.4 --filter @persona-memory/web exec tsc --noEmit -p tsconfig.json`
- Output excerpt: passed.

- Command: `npx -y pnpm@9.15.4 exec eslint apps/web/scripts/check-viewport-fit.ts apps/web/src/shell/AppShell.tsx apps/web/src/roles/RoleRegistryPage.tsx apps/web/src/roles/RoleRegistryPage.test.tsx apps/web/src/chat/PersonaChatPage.tsx apps/web/src/profile/ProfilePreviewPage.tsx apps/web/src/profile/ProfileBuildPage.tsx apps/web/src/trace/TraceConsoleChatDetailView.tsx apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx apps/web/src/workspaces/WorkbenchLandingPage.tsx apps/web/src/workspaces/WorkspaceControlPage.tsx --max-warnings=0`
- Output excerpt: passed.

- Command: `npx -y pnpm@9.15.4 exec vitest run apps/web --passWithNoTests`
- Output excerpt: `Test Files 24 passed (24)`, `Tests 120 passed (120)`.

- Command: `npx -y pnpm@9.15.4 --filter @persona-memory/web hydration:check`
- Output excerpt: `bodyEmotionStyleCount: 0`, `hydrationMessages: []`, `pageErrors: []`.

- Command: `PERSONA_CHECK_MAIN_SCROLL=1 ... pnpm --filter @persona-memory/web viewport:check`
- Output excerpt: `checked: 30`, `failures: 0`.

- Command: `git diff --check`
- Output excerpt: passed.

- Command: `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" <touched implementation files>`
- Output excerpt: only `apps/web/src/chat/PersonaChatPage.tsx` chat input placeholders were found: `Search by name` and `Message ${targetName}...`. These are existing UI placeholder attributes, not test doubles or fake runtime state.

- Command: `npx -y pnpm@9.15.4 lint`
- Output excerpt: passed.

- Command: `npx -y pnpm@9.15.4 typecheck`
- Output excerpt: not passed in the current worktree. Failure is outside this UI patch: `apps/worker/src/persona-chat-reply-provider.test.ts` is missing required `historyBlocks` in a provider input fixture.

- Command: `npx -y pnpm@9.15.4 test`
- Output excerpt: not passed in the current worktree. Failures are outside this UI patch: DeepAgent/provider-surface tests currently expect older provider input/surface registry shapes while modified contracts/provider files introduce `historyBlocks` and new surface ids.
