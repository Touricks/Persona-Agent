# PersonaMemory UI Migration R7 Evidence Pack

Date: 2026-07-02

## Source Gate

Result: pass.

- `pwd`: `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`
- Branch: `0630_v10_s2`
- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`: present, 3360 lines.
- `docs/reference/UI_design/project/PersonaMemory Landing.dc.html`: present, 489 lines.
- `docs/reference/UI_design/project/support.js`: present, 1658 lines.
- `docs/core/`: present.
- `docs/persona_memory_v10/product/`: present.
- Topology present: `apps/web`, `apps/api`, `apps/worker`, `packages/contracts`, `packages/db`, `packages/persona-core`, `packages/deepagent-runtime`, and local provider/runtime packages.

Source gate commands run:

```bash
pwd
git status --short --branch
find docs/reference/UI_design -maxdepth 5 -type f | sort
find docs/core -maxdepth 4 -type f | sort | sed -n '1,160p'
find docs/persona_memory_v10/product -maxdepth 4 -type f | sort | sed -n '1,160p'
find apps packages -maxdepth 3 -name package.json -print | sort
node -v
npx -y pnpm@9.15.4 -v
```

## Design Read Log

- Read R7 task file: `docs/persona_memory_v10/prompts/07020800-UIMigration3/tasks/07_r7_qa_evidence.md`.
- Re-read universal contract: `docs/persona_memory_v10/prompts/07020800-UIMigration3/tasks/00_universal_design_parity_contract.md`.
- Refreshed target sections from `PersonaMemory Observatory.dc.html`: Workbench, Workspace Home, Import, Roles, Profile Build, Chat, Trace Console, and Profile Preview.
- Refreshed Landing source and imports from `PersonaMemory Landing.dc.html`.
- Followed import `./support.js`.
- Inspected embedded Observatory handlers only for visual-state mapping. Prototype data, demo mutations, and simulate toggles were not copied.

## Route Verdicts

| Route | Active component | Data/API source | Verdict |
|---|---|---|---|
| `/` | `WorkbenchLandingPage` | `loadWorkspaceCatalog` and workspace create/rename/delete clients | Pass |
| `/workspaces/[workspaceId]` | `WorkspaceControlPage` | `loadWorkspaceHomeSummary`, `WorkspaceHomeSummary.modules/activity/nextActions` | Pass |
| `/workspaces/[workspaceId]/import` | `ImportConversationPage` | `submitConversationImport` Product API proxy | Pass |
| `/workspaces/[workspaceId]/roles` | `RoleRegistryPage` | `loadRoleBindingView`, binding/delete/role update clients | Pass |
| `/workspaces/[workspaceId]/profile/build` | `ProfileBuildPage` | source/role read models, `startProfileBuild`, Trace profile-build detail | Pass |
| `/workspaces/[workspaceId]/profile/preview` | `ProfilePreviewPage` | `loadProfilePreview`, `restoreProfilePreviewHead` | Pass |
| `/workspaces/[workspaceId]/chat` | `PersonaChatPage` | Profile Preview targets and `listPersonaChatSessions` | Pass |
| `/workspaces/[workspaceId]/chat/[sessionId]` | `PersonaChatSessionPage` | session/messages/response status/roles/chat transcript import/Trace chat detail | Pass |
| `/workspaces/[workspaceId]/trace` | `TraceConsoleWorkspaceView` | `getTraceConsoleOverview` | Pass |
| `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` | `TraceConsoleProfileBuildDetailView` | `getTraceConsoleProfileBuildDetail` | Pass |
| `/workspaces/[workspaceId]/trace/chat/[sessionId]` | `TraceConsoleChatDetailView` | `getTraceConsoleChatSessionDetail` | Pass |
| `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]` | `TraceConsoleChatDetailView` | `getTraceConsoleChatMessageDetail` | Pass |

Root compatibility pages `/import`, `/roles`, `/profile`, `/chat`, and `/trace` remain workspace-selection blockers through `WorkspaceRequiredPage`; they do not host old module UIs.

## Screenshots

Fresh R7 screenshots:

- `apps/web/output/playwright/r7-final/workbench.png`
- `apps/web/output/playwright/r7-final/workspace-home.png`
- `apps/web/output/playwright/r7-final/import.png`
- `apps/web/output/playwright/r7-final/roles.png`
- `apps/web/output/playwright/r7-final/profile-build.png`
- `apps/web/output/playwright/r7-final/profile-preview.png`
- `apps/web/output/playwright/r7-final/chat-landing.png`
- `apps/web/output/playwright/r7-final/chat-session.png`
- `apps/web/output/playwright/r7-final/chat-import-modal.png`
- `apps/web/output/playwright/r7-final/trace-overview.png`
- `apps/web/output/playwright/r7-final/trace-profile-build.png`
- `apps/web/output/playwright/r7-final/trace-chat-session.png`
- `apps/web/output/playwright/r7-final/trace-chat-message.png`

Browser evidence used real local Product API data:

- Workspace: `workspace_821f9c1b-ea59-4b64-97ac-0559b045518e`
- Profile Build run: `profile_build_run_5224d29f-b61f-44a4-816f-e808023d8b3f`
- Chat session: `chat_session_a7ca7c7c-8f46-4011-94e8-8a9aae347307`
- User message: `chat_message_5e3b1646-c202-4979-9c4a-e2d9903c5a30`

Browser probe result:

- Every migrated workspace route had the expected target marker/text.
- Route content containers had `.MuiCard-root` count `0`.
- Route content containers had `.MuiDrawer-root` count `0`; the shared AppShell may still render responsive navigation.
- No visible `legacy`, `classic`, `old UI`, `new UI`, feature flag, manual DTO, or `/test` text appeared in route content.
- Browser console/page error arrays were empty.
- Explicit chat transcript import modal opened and displayed `Confirm import`, but was not confirmed.

## Data Truth

| Field class | Source |
|---|---|
| Workbench workspace names/counts/dates | `GET /api/workspaces` read model |
| Workspace Home module status/counts/activity | `GET /api/workspaces/:workspaceId/home-summary` |
| Shell module chips | `WorkspaceHomeModule.status`; absent when module states are absent; `unknown` only when a loaded module is missing |
| Import result | `ConversationSourceImportResponse` |
| Roles and bindings | role/source/speaker binding Product API read models |
| Profile Build readiness and run detail | source/role read models plus Trace Console profile-build detail |
| Profile Preview domains/version/restore | `ProfilePreviewResponse` and restore-head Product API |
| Chat targets/sessions/messages | Profile Preview and Persona Chat Product API read models |
| Chat reply status | persisted message `replyStatus` plus `assess_persona_reply_status` Trace proof |
| Trace events/details | Trace Console read APIs only |

No browser-local product truth, fake product state, prototype data, or hardcoded product readiness was added in R7.

## No-Dual-UI Gate

Result: pass.

- Active migrated routes import Observatory-aligned components directly.
- No old/current/new toggle, feature flag, query param mode, hidden old panel, or alternate old route was found.
- No source imports `docs/reference/UI_design`, `.dc.html`, or `support.js`.
- `localStorage` and `sessionStorage` scan: no hits.
- Active route bodies no longer render the old generic MUI Card/List/Drawer module compositions.

## Product Boundary Gate

Result: pass.

- Target/context/other semantics remain in Roles and Profile Build scope.
- Profile Preview restore uses Product API and does not create a browser-local commit.
- Ordinary Chat does not write long-term memory automatically.
- Explicit chat transcript import is gated behind confirmation and uses Product API only.
- Persona Agent reply status is backend/tool-owned.
- Trace Console remains read-only and uses GET/read APIs only.
- No Agentopia simulation, reward, numeric personality, proactive message, real IM, manual DTO builder, or `/test` route was added.

## Commands Run

```bash
npx -y pnpm@9.15.4 local:provider:check
npx -y pnpm@9.15.4 test apps/web/src/trace/TraceConsoleWorkspaceView.test.tsx apps/web/src/trace/TraceConsoleChatDetailView.test.tsx apps/web/src/trace/TraceConsoleProfileBuildDetailView.test.tsx
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check
npx -y pnpm@9.15.4 --filter @persona-memory/web exec node --input-type=module
```

R7 required scans:

```bash
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "legacy|classic|oldUi|currentUi|newUi|useOld|useLegacy|uiVariant|featureFlag|fallbackUi" apps/web -g '*.ts' -g '*.tsx' -i || true
rg -n "PersonaSnapshot|EvidenceGap\\[\\]|direct \\| applied \\| bounded \\| no_answer|/test" apps packages docs/core docs/persona_memory_v10 -g '*.ts' -g '*.tsx' -g '*.md' || true
rg -n "replyStatus|PersonaReplyStatus|assess_persona_reply_status" apps packages -g '*.ts' -g '*.tsx'
rg -n "localStorage|sessionStorage" apps packages -g '*.ts' -g '*.tsx'
rg -n "manual DTO|manualDto|fixture builder|repair|replay" apps packages docs/core docs/persona_memory_v10 -i || true
rg -n "hardcoded.*ready|status: ['\"]ready['\"]|label: ['\"]ready['\"]" apps/web -g '*.ts' -g '*.tsx' -i || true
```

Scan classification:

- Mock/fake/dummy hits are tests and external-boundary fakes.
- `/test`, `manual DTO`, `PersonaSnapshot`, and `EvidenceGap[]` hits are docs, guardrails, or negative tests.
- `replyStatus` hits are expected contracts, runtime enforcement, repository persistence, Trace proof, Chat UI display, and tests.
- `repair` hits are mostly `repairAndBoundaryPatterns` domain fields, docs, restore audit enum `admin_repair`, or negative Trace tests.
- `replay` hits are queue outbox terminology and docs; no Trace replay UI exists.
- `ready` hits are API client discriminated-union states, contract-backed module states, tests, or chip styling. Shell no longer defaults missing module readiness to `ready`.

Final check results after R6/R7 docs:

- `local:provider:check`: pass.
- `typecheck`: pass.
- `test`: pass, 45 files and 271 tests.
- `lint`: pass.
- `git diff --check`: pass.

## Final Gap Register

No remaining P0 blocker for the migrated UI routes.

Deferred P1:

- Further reduce secondary raw identifiers in deep audit views where copyable metadata is not essential.
- Add a repeatable end-to-end Playwright script for the full import/bind/build/preview/chat/trace workflow.
- Consider Product API hardening for richer future chat role filtering before adding more role-resolution UI.
- Revisit broad `suppressHydrationWarning` posture separately; current browser smoke showed no console/page errors.

## Current UI Decommission

- `/` and `/workspaces/[workspaceId]` do not render the old visual page composition.
- Import, Roles, Profile Build, Profile Preview, Chat, and Trace active routes no longer render their old generic module bodies.
- Deep trace routes render read-only Observatory-style detail pages.
- No migrated route exposes old UI below, beside, behind, or through a switch.
- No old/new toggle, feature flag, query param mode, fallback old page, `/test`, or manual DTO builder was added.

R2+ module migration is safe from a shell/current-UI-decommission standpoint. R7 final QA found no P0 blocker.
