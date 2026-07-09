---
type: fix
scope: web
layers: [web]
status: completed
date: 2026-07-03
---

# UI Finetune 0703 — Fix Report

Note: the issue README asks for this report under `docs/logs/issues/UI-fintune-0703/report.md`; that path contains a typo ("fintune"), so the report is saved in the actual issue folder `docs/logs/issues/UI-finetune-0703/`.

## Issue 1 — Long pasted transcript pushes "Import source" out of reach (image.png)

**Change:** `apps/web/src/import/ImportConversationPage.tsx` — added `maxRows={16}` to the "Paste transcript text" multiline `TextField` (it previously had only `minRows={11}` and grew without bound).

**Deviation from the recommended plan:** the recommendation was to wrap the paste area in a separately sized object with dynamic height that reserves space for the Import source block. MUI's `maxRows` achieves the same outcome idiomatically: the textarea grows dynamically between 11 and 16 rows, then scrolls internally, so the action row below it always stays in view. No extra wrapper layout was introduced.

**Evidence:** with ~900 lines pasted, the textarea holds at 320px client height and scrolls internally (scrollHeight ≈ 18400px); the "Import source" button sits at y≈724 in a 900px viewport and the page itself does not scroll. See `evidence/after-import-long-paste.png`.

## Issue 2 — Remove "manual book" page-header subtitles (image.png)

Removed the explanatory subtitle paragraph under the page title on every page that used the pattern (titles kept):

| File | Removed subtitle |
|---|---|
| `apps/web/src/import/ImportConversationPage.tsx` | "Add Feishu transcript text or canonical JSONL as a source for this workspace. Raw text appears only here as import input." |
| `apps/web/src/roles/RoleRegistryPage.tsx` | "Bind document-local speakers to workspace people before starting Profile Build." |
| `apps/web/src/profile/ProfileRouteIndexPage.tsx` | "Profile is split into workflow explainability and saved Persona profile preview surfaces." |
| `apps/web/src/profile/ProfileBuildPage.tsx` | "Watch extraction, verification, and merge turn processed conversations into five-domain memory." |
| `apps/web/src/profile/ProfilePreviewPage.tsx` | "Browse active and historical five-domain Persona profiles for target people." |
| `apps/web/src/chat/PersonaChatPage.tsx` | "Talk with a Persona Agent grounded in that character's saved memory." |
| `apps/web/src/trace/TraceConsoleWorkspaceView.tsx` | "A calm record of what happened to imports, bindings, builds, and chats. …" (the `Read-only` chip is kept) |

The Workbench landing hero copy was left untouched — it is marketing/landing copy, not an in-app manual block.

## Issue 3 — Profile Build layout rebalance (image2.png)

All in `apps/web/src/profile/ProfileBuildPage.tsx`:

1. **Build Readiness shrunk.** Removed the sentence "Source readiness, speaker binding, and target role scope are checked before a build can queue." and tightened the card padding/spacing so it reads as a compact status strip.
2. **Target Scope fixed width.** Build Readiness and Target Scope now share one top row on desktop: readiness is flexible, Target Scope is a fixed 320px card with the title stacked above the chips. This roughly halves the vertical space the two blocks used to take.
3. **Five-Domain Extraction promoted and made horizontal.** The section moved above Mission Control Timeline as the first block of the left column, so it is visible without scrolling ("not folded"). Each domain is now one full-width horizontal row (label → candidates/accepted/rejected metrics → status chip, with the availability note on a single line underneath), instead of two tall cards per row. The product field names (`RoleProfile`, `DialogueStyleProfile`, `DecisionActionProfile`, `RelationshipMemory`, `TopicMemory`) were removed from the cards; the helper remains in use by the Candidate-and-rejection trace summary, which is a trace-detail surface and keeps the product terms.
4. **Build Scope made visible.** The "Open Trace Console / Open profile-build trace" button moved out of the Build Run card to the bottom of the side column (new `ProfileBuildTraceLink` component), so the right column reads Build Run (start button + notices) → Build Scope → trace link. Build Scope's "Processed sources / Target people / Context people" is now above the fold at 1440×900.

**Deviation from the recommended plan:** the recommendation only covered the horizontal single-column domain rows; the readiness/target-scope merged top row and the trace-link relocation were added to actually free the vertical space the issue complains about.

**Test update:** `ProfileBuildPage.test.tsx` no longer asserts the removed product field names on the Profile Build page (domain display labels such as "Role & Identity" are still asserted). `apps/web/src/chat/PersonaChatPage.test.tsx` assertions updated for the translated strings (see Issue 4).

**Evidence:** `evidence/after-profile-build.png` — all five domain rows, Build Run, and Build Scope visible in one 1440×900 viewport; no readiness sentence; Target Scope fixed at 320px.

## Issue 4 — Remove Chinese explainer on Chat page (image3.png)

**Change:** `apps/web/src/chat/PersonaChatPage.tsx` — removed the panel copy "这会把你这边的对话导入为新的记忆来源，对方的回复不会影响其画像。" from the "Import chat into memory" Memory Context block. The user-message-only policy is still communicated in English by the confirmation dialog ("Only your side of this conversation becomes a new memory source. The persona reply is context only …"), so no policy information is lost.

**Extension (same rationale — this is an English page):** the two remaining Chinese UI strings on the Chat page were translated:
- contact-search empty state `未找到匹配的联系人` → "No matching contacts found"
- empty-thread placeholder `开始和 TA 聊天` → "Start chatting with this persona"

After this change no CJK text renders anywhere in the web UI (verified in-browser on the Chat page and by repo scan; the only remaining Chinese in `apps/web` is parser test fixture data).

**Evidence:** `evidence/after-chat.png`.

## Housekeeping

- `apps/web/README.md` updated: Import paste editor height-bounding, and the Import-chat-into-memory panel copy note.
- No API/proxy/worker/contract changes → no new Postman collection needed; no provider-backed behavior touched.
- No new free-text product inputs were introduced (Testing policy unaffected).

## Validation

- `pnpm typecheck` — pass; `pnpm test` — 61 files / 408 tests pass; `pnpm lint` — pass (`--max-warnings=0`); `git diff --check` — clean.
- `rg "TODO|FIXME|stub|placeholder|mock|fake|dummy"` over touched files: only legitimate input `placeholder` attributes.
- Browser validation (Playwright against the running dev stack, web `127.0.0.1:3000` + API `127.0.0.1:8787`, viewport 1440×900) on a throwaway dev account/workspace (`ui-finetune-0703@test.local` / workspace "UICheck", left in the local dev DB):
  - Import: long-paste containment + button reachability + subtitle removed.
  - Profile Build: compact readiness row, fixed-width Target Scope, Five-Domain first and horizontal, product names gone, Build Scope in-viewport.
  - Chat: Chinese explainer gone, no CJK text remaining, import panel/dialog intact.
  - Roles / Profile Preview / Trace: subtitles removed, pages render, Trace keeps its `Read-only` chip.
