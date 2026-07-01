# PersonaMemory v10 Current UI Decommission Map

Date: 2026-07-01

Purpose: classify current P0 route-level UI so each migration phase retires the
old rendered implementation instead of layering Observatory UI on top of it.

Classification values:
1. replace now
2. replace in later phase
3. extract data logic then retire
4. keep as non-rendering helper
5. delete

## Route And Component Map

| Surface | Current route | Current visual components | Current data/API logic to preserve | Current UI elements to retire | Target UI_design replacement | Retirement phase | Acceptance evidence |
|---|---|---|---|---|---|---|---|
| Workbench Landing | `/` | `WorkbenchLandingPage`, `AppShell`, MUI `Card` catalog, inline create/rename/delete/bulk delete dialogs | `workspace-client.ts` catalog CRUD/bulk delete functions and typed API states | Light shell, generic card hierarchy, ID-first metadata, old create form composition | Observatory Workbench catalog with workspace cards, status chips, new workspace and delete-selected affordances | Phase 1 | `/` renders only Observatory shell/catalog; no legacy catalog component imported by active route except extracted data helpers |
| Workspace Home | `/workspaces/[workspaceId]` | `WorkspaceControlPage`, `AppShell`, `renderWorkspaceState`, static route cards from `getWorkspaceShellReadModel` | `workspace-client.ts` detail load; route href generation if converted to non-rendering helper | "Workspace Control" page, generic module cards, static ready/waiting chips, raw workspace id as primary copy | Observatory Workspace Home with metadata, source/persona counts, module cards, next action, activity feed | Phase 1 | `/workspaces/[workspaceId]` uses data-backed summary or explicit unknown/loading state; static shell readiness no longer drives product status |
| Active app shell | All workspace P0 routes | `AppShell`, `shell/theme.ts`, `shell/read-model.ts` rendered navigation/status | Route definitions and href generation can be extracted if useful | Current light operational `AppBar`/`Drawer`, old nav structure, `v10 shell` copy, status chip as route readiness | Observatory shell with dark tokens, sidebar/workspace identity, target IA, responsive navigation | Phase 1 | No active P0 route renders old light shell; shell read model is removed, replaced, or non-rendering navigation helper |
| Root compatibility blockers | `/import`, `/roles`, `/profile`, `/chat`, `/trace` | `WorkspaceRequiredPage` rendered inside `AppShell` | Workspace-selection blocker behavior | Full light-shell blocker page if it preserves old shell | Observatory-compatible blocker or redirect to Workbench | Phase 1 | Compatibility routes redirect/block only and do not host old module UI |
| Import | `/workspaces/[workspaceId]/import` | `ImportConversationPage`, `ImportResultPanel`, `AppShell`, MUI card form | `import-client.ts`, `import-api-proxy.ts`, POST source behavior, result DTO parsing | Old light form/page composition, old result card styling | Observatory import form, result panel, quality/status warnings, next actions | Phase 2 | Import still POSTs to real API and old visual page is no longer rendered |
| Roles / Binding | `/workspaces/[workspaceId]/roles` | `RoleRegistryPage`, `RoleRegistryContent`, `RoleRegistryReadyContent`, old source/role cards and controls | `role-binding-client.ts`, decision builders, validation helpers, source split helpers, pending source delete API | Old page grouping, old processed/pending card visuals, old copy that hides target/context/other semantics | Observatory Role Registry with role sections, source speaker binding cards/table, processed history | Phase 2 | Five decisions preserved; old rendered role registry composition retired |
| Profile split landing | `/workspaces/[workspaceId]/profile` | `ProfileRouteIndexPage`, `AppShell`, link cards | Link target semantics if still needed | Old bridge card page as active UX | Observatory shell navigation or concise route blocker/redirect | Phase 3 or Phase 4 | Profile entry does not preserve old full-page bridge if Build/Preview are target routes |
| Profile Build | `/workspaces/[workspaceId]/profile/build` | `ProfileBuildPage`, current readiness/run/detail cards, `AppShell` | `profile-build-client.ts`, `profile-build-explainability.ts`, polling helper, trace detail proxy | Technical/ID-heavy cards, old readiness copy, old run detail presentation | Observatory readiness, seven-step timeline, five-domain progress, explainability summaries | Phase 3 | Build behavior/polling preserved through extracted clients/helpers; old visual composition not rendered |
| Profile Preview | `/workspaces/[workspaceId]/profile/preview` | `ProfilePreviewPage`, target selector, commit card, five domain cards, `AppShell` | `profile-preview-client.ts`, target selector behavior, five-domain DTO parsing | Old commit card/layout, raw id as primary copy, missing version timeline | Observatory five-domain dashboard, active/historical context, version timeline, restore confirmation | Phase 4 | Preview read model still used; no raw source/provider payload display; old preview layout retired |
| Chat landing | `/workspaces/[workspaceId]/chat` | `PersonaChatPage`, target role cards, session start UI, `AppShell` | `persona-chat-client.ts`, profile-preview load, start/list session clients | Old target role card layout and partial agent card copy | Observatory contact/session layout with truthful active profile/version status | Phase 5 | Real sessions/profile data used; no fake Persona Agent card state |
| Chat session | `/workspaces/[workspaceId]/chat/[sessionId]` | `PersonaChatSessionPage`, current message list/composer/status/import modal, `AppShell` | Chat client, polling/status helpers, transcript import client and typed result state | Old single-column chat page, old status presentation, old import modal layout | Observatory split chat layout with thread, composer, memory/status panel, explicit import policy/result | Phase 5 | Reply status is backend/tool-owned; composer remains the only ordinary free-text chat input |
| Trace overview | `/workspaces/[workspaceId]/trace` | `TraceConsoleWorkspaceView`, current section cards, `AppShell` | `trace-console-client.ts`, overview proxy/read model | Old read-only card sections and operational layout | Observatory trace timeline with filters/categories and read-only detail drawer | Phase 6 | Trace remains read-only and data-backed; old overview visuals retired |
| Trace chat detail | `/workspaces/[workspaceId]/trace/chat/[sessionId]`, `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]` | `TraceConsoleChatDetailView`, proof panels, tool call cards, `AppShell` | Chat trace client/proxy, status proof selectors, final-response detector | Old card/detail layout and ID-heavy proof display | Observatory read-only chat trace detail with tool order and ProfileBlock/status proof | Phase 6 | Status/tool proof preserved; no write controls |
| Trace profile-build detail | Missing active page | No page file; profile-build detail currently embedded in Build route through helper/proxy | Existing proxy and `buildProfileBuildExplainabilityResponse` if reused | Missing route, plus any embedded-only navigation assumption | Standalone read-only Observatory profile-build trace detail route | Phase 6 | `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` renders read-only detail or documented blocker |

## Component Classification

| Current component/helper | Classification | Preserve/extract | Retirement requirement |
|---|---|---|---|
| `apps/web/src/shell/AppShell.tsx` | replace now | Route/nav href data may be extracted | Must stop rendering current light shell by end of Phase 1 |
| `apps/web/src/shell/theme.ts` | replace now | MUI provider boundary stays | Replace light theme tokens with Observatory-compatible tokens in Phase 1 |
| `apps/web/src/shell/read-model.ts` | extract data logic then retire | Route href generation can become non-rendering helper | Static status/readiness must not drive active product UI |
| `apps/web/src/workspaces/WorkbenchLandingPage.tsx` | extract data logic then retire | Workspace CRUD state/use of `workspace-client.ts` | Active `/` route must render target Workbench composition |
| `apps/web/src/workspaces/WorkspaceControlPage.tsx` | extract data logic then retire | Workspace load and route links if needed | Active workspace home must render target summary/activity/cards |
| `apps/web/src/workspaces/WorkspaceRequiredPage.tsx` | replace now | Blocker semantics | Must be Observatory-compatible blocker/redirect only |
| `apps/web/src/import/ImportConversationPage.tsx` | replace in later phase | Import client, form state, typed result handling | Retire old visual composition in Phase 2 |
| `apps/web/src/import/ImportResultPanel` | replace in later phase | Result DTO rendering logic if useful | Replace with target result panel in Phase 2 |
| `apps/web/src/roles/RoleRegistryPage.tsx` visual components | replace in later phase | Validation and decision-building helpers | Retire old rendered role registry in Phase 2 |
| `apps/web/src/roles/role-binding-client.ts` | keep as non-rendering helper | API clients/selectors | Continue as data helper if still current |
| `apps/web/src/profile/ProfileRouteIndexPage.tsx` | replace in later phase | Link targets only | Retire old bridge page by Phase 3/4 |
| `apps/web/src/profile/ProfileBuildPage.tsx` visual components | replace in later phase | Polling, build client, explainability mapping | Retire old rendered build composition in Phase 3 |
| `apps/web/src/profile/profile-build-client.ts` | keep as non-rendering helper | API client and DTO state | Continue if contracts remain current |
| `apps/web/src/profile/profile-build-explainability.ts` | keep as non-rendering helper | Trace detail mapping and polling rules | Continue if it does not encode visual layout |
| `apps/web/src/profile/ProfilePreviewPage.tsx` visual components | replace in later phase | Preview client and selector logic | Retire old rendered preview in Phase 4 |
| `apps/web/src/profile/profile-preview-client.ts` | keep as non-rendering helper | API client and DTO parsing | Continue if contracts remain current |
| `apps/web/src/chat/PersonaChatPage.tsx` visual components | replace in later phase | Chat client/session start state | Retire old landing composition in Phase 5 |
| `apps/web/src/chat/PersonaChatSessionPage.tsx` visual components | replace in later phase | Message/status/import clients and polling | Retire old session composition in Phase 5 |
| `apps/web/src/chat/persona-chat-client.ts` | keep as non-rendering helper | Chat/session/import API clients | Continue if contracts remain current |
| `apps/web/src/trace/TraceConsoleWorkspaceView.tsx` visual components | replace in later phase | Read-only overview client mapping | Retire old overview composition in Phase 6 |
| `apps/web/src/trace/TraceConsoleChatDetailView.tsx` visual components | replace in later phase | Status proof selectors and read-only trace mapping | Retire old detail composition in Phase 6 |
| `apps/web/src/trace/trace-console-client.ts` | keep as non-rendering helper | Read-only trace API clients | Continue if contracts remain current |

## Temporary Coexistence

Temporary coexistence is not accepted for active user-facing P0 routes. During a
phase, old visual components may remain in the repository only when they are no
longer imported by active routes, or when the phase has not reached their
retirement phase yet. Any exception must be reported as a blocker with owner and
deadline.
