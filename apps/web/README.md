# apps/web

Status: Login/register auth slice — real Landing/Auth register/login, root routing middleware, and session-aware shell logout.

## Code Files

- `proxy.ts`: root routing middleware — verifies the `pm_session` cookie's `jose` signature and expiry only (no DB call), redirecting `/` to `/workbench` when valid or `/landing` otherwise.
- `proxy.test.ts`: Vitest coverage for missing/invalid/expired/valid session cookie redirect targets.
- `app/layout.tsx`: root App Router document layout, MUI App Router cache provider, shell theme provider, baseline styles, and narrow extension-safe html hydration suppression.
- `app/providers.tsx`: client-side provider boundary for `AppRouterCacheProvider`, shell `ThemeProvider`, and `CssBaseline` so the server layout does not pass non-serializable MUI theme functions to client components.
- `app/page.tsx`: redirect-safety-net fallback for `/` — `proxy.ts` handles the real redirect before this normally renders; this only covers the case where middleware is bypassed, and redirects to `/landing` client-side.
- `app/landing/page.tsx`: public Landing/Auth route wrapping `LandingAuthFacadePage`, now backed by real register/login.
- `app/api/auth/register/route.ts`: same-origin Next proxy for Product API account registration.
- `app/api/auth/login/route.ts`: same-origin Next proxy for Product API login.
- `app/api/auth/logout/route.ts`: same-origin Next proxy for Product API logout.
- `app/api/auth/session/route.ts`: same-origin Next proxy for reading the current Product API session.
- `app/workbench/page.tsx`: Workbench Landing route with workspace catalog entry point.
- `app/import/page.tsx`: root-level Import blocker that requires a selected workspace.
- `app/api/workspaces/route.ts`: same-origin Next proxy for Product API workspace catalog reads and creation.
- `app/api/workspaces/bulk-delete/route.ts`: same-origin Next proxy for Product API workspace bulk deletion.
- `app/api/workspaces/[workspaceId]/route.ts`: same-origin Next proxy for Product API workspace read, rename, and delete routes.
- `app/api/workspaces/[workspaceId]/home-summary/route.ts`: same-origin Next proxy for Product API Workspace Home summary reads.
- `app/api/workspaces/[workspaceId]/roles/route.ts`: same-origin Next proxy for Product API workspace role reads and creation.
- `app/api/workspaces/[workspaceId]/roles/[roleId]/route.ts`: same-origin Next proxy for Product API workspace role display-field updates.
- `app/api/workspaces/[workspaceId]/profile-builds/route.ts`: same-origin Next proxy for Product API Profile Build start route.
- `app/api/workspaces/[workspaceId]/profile-preview/route.ts`: same-origin Next proxy for Product API Profile Preview dashboard reads with target/commit query preservation.
- `app/api/workspaces/[workspaceId]/profile-preview/restore-head/route.ts`: same-origin Next proxy for Product API Profile Preview restore-head commands.
- `app/api/workspaces/[workspaceId]/persona-chat/sessions/route.ts`: same-origin Next proxy for Product API Persona Chat session list and creation.
- `app/api/workspaces/[workspaceId]/persona-chat/sessions/[sessionId]/route.ts`: same-origin Next proxy for Product API Persona Chat session detail reads.
- `app/api/workspaces/[workspaceId]/persona-chat/sessions/[sessionId]/messages/route.ts`: same-origin Next proxy for Product API Persona Chat message list and user-message sends.
- `app/api/workspaces/[workspaceId]/persona-chat/sessions/[sessionId]/messages/[userMessageId]/response-status/route.ts`: same-origin Next proxy for Product API Persona Chat response-status reads.
- `app/api/workspaces/[workspaceId]/chat-transcript-imports/route.ts`: same-origin Next proxy for explicit Product API Persona Chat transcript imports.
- `app/api/workspaces/[workspaceId]/trace/route.ts`: same-origin Next proxy for Product API Trace Console overview reads.
- `app/api/workspaces/[workspaceId]/trace/chat/[sessionId]/route.ts`: same-origin Next proxy for Product API Persona Chat session trace detail reads.
- `app/api/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]/route.ts`: same-origin Next proxy for Product API Persona Chat message trace detail reads.
- `app/api/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]/route.ts`: same-origin Next proxy for persisted Product API Profile Build trace detail with web-facing explainability fields.
- `app/api/workspaces/[workspaceId]/sources/route.ts`: same-origin Next proxy for Product API source binding summary reads and source imports.
- `app/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/route.ts`: same-origin Next proxy for Product API pending source deletion.
- `app/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/speaker-bindings/route.ts`: same-origin Next proxy for the Product API draft-based speaker binding commit.
- `app/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/speakers/[sourceSpeakerId]/binding-draft/route.ts`: same-origin Next proxy for Product API per-speaker binding draft saves.
- `app/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/speakers/route.ts`: same-origin Next proxy for Product API source speaker and binding reads.
- `app/roles/page.tsx`: root-level Roles blocker that requires a selected workspace.
- `app/profile/page.tsx`: root-level Profile blocker that requires a selected workspace.
- `app/chat/page.tsx`: root-level Chat blocker that requires a selected workspace.
- `app/trace/page.tsx`: root-level Trace blocker that requires a selected workspace.
- `app/workspaces/[workspaceId]/page.tsx`: workspace route with Workspace Home module summary, next action, and activity feed.
- `app/workspaces/[workspaceId]/import/page.tsx`: workspace-scoped Import route for Feishu text and canonical JSONL source import.
- `app/workspaces/[workspaceId]/roles/page.tsx`: workspace-scoped data-backed Role Registry and source speaker binding route.
- `app/workspaces/[workspaceId]/profile/page.tsx`: backward-compatible workspace-scoped Profile index with links to Profile Build and Profile Preview.
- `app/workspaces/[workspaceId]/profile/build/page.tsx`: workspace-scoped Profile Build workflow and explainability route.
- `app/workspaces/[workspaceId]/profile/preview/page.tsx`: workspace-scoped Profile Preview dashboard route for active or requested PersonaDocument display.
- `app/workspaces/[workspaceId]/chat/page.tsx`: workspace-scoped Persona Chat target discovery and session start route.
- `app/workspaces/[workspaceId]/chat/[sessionId]/page.tsx`: workspace-scoped Persona Chat deep-link route that reuses the main Chat page and preselects the referenced conversation.
- `app/workspaces/[workspaceId]/trace/page.tsx`: workspace-scoped Trace Console page backed by Product API read models.
- `app/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]/page.tsx`: workspace-scoped read-only Profile Build trace detail route.
- `app/workspaces/[workspaceId]/trace/chat/[sessionId]/page.tsx`: workspace-scoped read-only Persona Chat session trace detail route.
- `app/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]/page.tsx`: workspace-scoped read-only Persona Chat message trace detail route.
- `app/globals.css`: global document styles, viewport-height document constraint, Observatory font import, dark baseline, link styles, and visual-only starfield animation keyframes.
- `src/index.ts`: public exports for shell code.
- `src/chat/PersonaChatPage.tsx`: client-rendered Persona Chat page that lists searchable Persona contacts, opens the selected contact's message thread directly inside a fixed-height three-column chat frame, supports deep-link preselection by persisted conversation, starts persisted conversations only when the first user message is sent, keeps contacts/messages/memory context internally scrollable, renders the composer, and shows four collapsible Memory Context blocks backed by messages, active PersonaDocument metadata, Trace Console profile-read evidence, and explicit user-confirmed chat import.
- `src/chat/PersonaChatPage.test.tsx`: server-rendered React tests for contact search, active/no-profile states, direct thread rendering, empty conversation copy, memory-context accordions, import entry/confirmation/result behavior, and API errors.
- `src/chat/PersonaChatRoute.test.tsx`: Vitest coverage that the deep-link chat route reuses `PersonaChatPage` instead of rendering a second chat UI component.
- `src/chat/persona-chat-client.ts`: contract-backed Persona Chat API client for session list/detail/start, workspace role owner selection, message list/send, response status, and explicit transcript import.
- `src/chat/persona-chat-client.test.ts`: Vitest coverage for Persona Chat route path construction, session/detail/message/status/import request parsing, payloads, and error envelopes.
- `src/chat/persona-chat-import-proxy.test.ts`: Vitest coverage for the same-origin transcript import proxy route.
- `src/import/ImportConversationPage.tsx`: client-rendered Observatory Import workflow for a route-param workspace with glass source intake, segmented parser selection, glowing upload surface, monospace transcript input, a collapsible canonical JSONL conversion guide with a copyable conversion prompt and field reference, Product API-backed loading/success/validation/dependency/quality warning/failure states, a copyable fix-it prompt on canonical JSONL parse errors, and next actions to Roles and Trace.
- `src/import/ImportConversationPage.test.tsx`: server-rendered React tests for Workbench Landing, workspace detail, scoped Import, root blocker pages, target-state source intake/result panels, result links, quality warnings, dependency errors, the canonical conversion guide, conversion/fix-it prompt content, and Trace non-import surface.
- `src/import/canonical-conversion-prompt.ts`: single source of truth for the canonical JSONL conversion prompt, the UI field reference/example line, and the fix-it prompt builder used after `SOURCE_IMPORT_PARSE_ERROR`; mirrors the parser contract in `packages/persona-core/src/source-import.ts` and is copied for reference at `docs/reference/input_example/canonical_conversion_prompt.md`.
- `src/auth/auth-client.ts`: browser-side Auth API client for register/login/session/logout, mapping an unauthenticated session read to a `signed-out` state rather than an error.
- `src/auth/auth-client.test.ts`: Vitest coverage for register/login/session/logout requests and error/signed-out mapping.
- `src/import/import-api-proxy.ts`: server-side Next route proxy helper for forwarding same-origin JSON API requests to the Fastify Product API, including the `cookie` request header and every upstream `Set-Cookie` response header so the `pm_session` cookie survives the proxy hop.
- `src/import/import-client.ts`: contract-backed scoped import payload, API submission, response parsing, error-state helpers, and canonical JSONL pre-normalization (markdown fence stripping plus top-level JSON array rejection) applied before submission.
- `src/import/import-client.test.ts`: Vitest coverage for scoped import payload submission, API dependency error mapping, client validation, and canonical JSONL pre-normalization.
- `src/profile/ProfileBuildPage.tsx`: client-rendered MUI Profile Build page for data-backed build readiness, height-aligned target/context scope summary, buildable processed source scope, bounded target/context role scope lists, target/context/other participation copy, build start, persisted run polling that auto-resumes on mount/reload for a workspace's latest queued/running run (not only after a same-session build start, via `getTraceConsoleOverview`/`selectResumableProfileBuildRunId`), a step timeline (workflow steps plus the aggregate `extract_profile_patch` rollup and its five per-section steps, surfaced as not-available until the worker produces them) with a live local elapsed-time ticker (`RunningStepElapsed`/`formatElapsedSeconds`), an explainer line while `extract_profile_patch` is running, and a per-section agent-run chip line (strategy/rounds/stopReason plus warning-tone fallback and sectionStatus) on persisted section steps, five-domain progress, an expandable per-trace provider-trace list (redacted rejection reasons shown for failed/rejected traces) plus expandable candidate/rejection summaries, expandable version/issue/warning summaries, redacted provider/error state, retention-discarded source guidance in the action panel, and links to the read-only Profile Build trace detail route.
- `src/profile/ProfileBuildPage.test.tsx`: server-rendered React tests for Profile Build readiness, target-scope copy, discarded-source messaging, persisted explainability, provider-trace rejection-reason rendering, running-step elapsed-time/domain-explainer copy, per-section agent-run chip rendering, `formatElapsedSeconds` formatting, completed/no-delta/partial/failed states, route index, and API error states.
- `src/profile/ProfilePreviewPage.tsx`: client-rendered Observatory Profile Preview dashboard for target selection, active/historical version metadata, version timeline preview, restore confirmation, read-model provenance, empty states, bounded expanded fact/pattern lists, bounded relationship/topic memory lists, and five-domain PersonaDocument glass panels. B6a renders relationship memory file-style via `<RelationshipEntryCard />`: the `currentSummary` heads each `owner -> counterpart` card, then append-only entries list newest-first (by `importOrdinal`) as 段序 layers with short source-document provenance chips and per-entry facts/patterns/boundaries — SSR-stable and still free of raw source text. B6b adds `<ProfilePreviewDomainStatusBadges />`: a five-domain tri-state badge row bound to `ProfilePreviewResponse.sectionStatuses`/`noEvidenceReasons` (有内容 / 无证据 with a native `noEvidenceReason` tooltip / 抽取失败 / neutral 未构建), rendered in canonical `profileSectionSchema` order with `profileBuildDomainMetadataMap` labels and fully SSR-stable.
- `src/profile/ProfilePreviewPage.test.tsx`: server-rendered React tests for Profile Preview target selector, empty states, active five-domain dashboard, version timeline restore dialog, directed relationship rendering with file-style entry layering (currentSummary header, 段序 entries newest-first, source-document chips), raw-source/raw-id suppression, and the B6b five-domain tri-state badges (extracted/empty-with-tooltip/failed states plus the neutral no-run fallback).
- `src/profile/ProfileRouteIndexPage.tsx`: compatibility page for old workspace `/profile` links with navigation to split Build and Preview routes.
- `src/profile/profile-build-client.ts`: contract-backed Profile Build API client for source/role read models, buildable default build request construction, build start submission, and persisted trace detail loading.
- `src/profile/profile-build-client.test.ts`: Vitest coverage for Profile Build API requests, persisted trace detail requests, default scope construction, discarded-source exclusion, and dependency error mapping.
- `src/profile/profile-build-explainability.ts`: adapter that preserves persisted Trace Console detail and adds the logical step views (workflow steps, the aggregate extraction rollup, and its five per-section steps) plus five-domain progress derived from durable candidate summaries when present; also selects which run (if any) should resume polling on mount via `selectResumableProfileBuildRunId`, given a workspace's Trace Console overview run summaries; and exposes pure per-section agent-run accessors `selectAgentRunSummary` / `selectSectionStatus` (typed narrowing over the passthrough `outputSummary.agentRunSummary` / `outputSummary.sectionStatus`) plus `groupProfileBuildToolCallsBySection` (splits `workflowToolCalls` into five per-section groups by the `profile-build:{runId}:{section}:{seq}:{toolName}` key / fallback `outputSummary.section`, ordered by loop `seq`).
- `src/profile/profile-build-explainability.test.ts`: Vitest coverage for step expansion, candidate-backed domain progress, empty progress, polling status selection, resumable-run selection (latest queued/running run resumes, terminal or empty run lists do not), typed agent-run summary selection (fixed/langchain, malformed rejection), section-status selection, and per-section toolcall grouping (seq order, key fallback to `outputSummary.section`).
- `src/profile/profile-build-trace-proxy.test.ts`: Vitest coverage for the Next trace detail proxy, Fastify route reuse, response preservation, and missing-run error pass-through.
- `src/profile/profile-preview-client.ts`: contract-backed Profile Preview API client, target/commit query path builder, and restore-head command helper.
- `src/profile/profile-preview-client.test.ts`: Vitest coverage for Profile Preview API path construction, restore payloads, response parsing, and error envelope mapping.
- `src/roles/RoleRegistryPage.tsx`: client-rendered Observatory Role Registry for bounded target/context people panels, compact role cards with menu-based role display-field editing, compact click-to-expand pending source queue, processed source history, pending source deletion, and internally scrollable per-speaker binding accordions that collapse to speaker name plus message count, expand into six decision controls (existing/new target, existing/new context, saved draft person, other) with duplicate-name rejection, and offer per-speaker draft saves persisted through the Product API; the source-level commit stays the only action that makes bindings effective and is gated on every speaker having a saved, unedited draft; processed sources render a read-only per-speaker binding history (bound person, class, or other-exclusion) inside the locked panel.
- `src/roles/RoleRegistryPage.test.tsx`: server-rendered React and helper tests for target/context registry rendering, shared primitive markers, source history split, processed-source lock state, speaker binding accordions with saved/unsaved draft chips, duplicate-name errors, merged existing-person/draft-person select options, saved-draft commit gating, processed-source binding history rows, and legacy action removal.
- `src/roles/role-binding-client.ts`: contract-backed Role Registry API client for source summaries, roles, role updates, source speakers with saved binding drafts, per-speaker binding draft saves, empty-body draft commit, and pending source deletion.
- `src/roles/role-binding-client.test.ts`: Vitest coverage for Role Registry API requests, pending source selection fallback, role updates, pending source deletion, per-speaker draft saves with typed duplicate-name errors, empty-body draft commit, and API dependency errors.
- `scripts/check-hydration.ts`: Playwright browser check that loads `/workbench`, fails on React hydration mismatch console/page errors, and verifies Emotion style tags are not inserted into `body`.
- `scripts/check-llm-merge-trace.ts`: Playwright browser check for LLM merge trace evidence that registers a fresh account, imports and builds the same source twice through the same-origin Next proxy with the browser session cookies, and verifies Trace Console evidence for the LLM merge plus the second build's no_delta outcome.
- `scripts/check-p5-chat-langchain-runtime.ts`: Playwright browser check for chat-module Phase 5 that sends topic, ambiguity, and long-history Persona Chat messages through the UI, then writes screenshots and trace evidence for default LangChain runtime validation.
- `scripts/check-viewport-fit.ts`: Playwright browser check that loads Workbench and discovered workspace routes at desktop and mobile viewports, failing when the browser document or desktop shell scroll root overflows outside the page-level containment contract, or when a route's configured skeleton anchors (per-page section-entry test ids) are missing or fall outside the desktop viewport.
- `src/shell/AppShell.tsx`: shared viewport-constrained Observatory app frame with deterministic visual-only starfield backdrop, catalog full-screen shell, compact internally scrollable workspace desktop sidebar, mobile route controls, optional Product API module status chips outside the compact desktop rail, Back to Workbench control, and a sidebar account footer that loads the real signed-in user via `loadSession()` and logs out through `logoutAccount()` before redirecting to `/landing`.
- `src/shell/read-model.ts`: read-only catalog and workspace-scoped shell route selectors with Workspace Home module status binding and no hardcoded readiness fallback.
- `src/shell/theme.ts`: Observatory dark MUI theme tokens for typography, glass cards, dialogs, buttons, chips, and App Router baseline styling.
- `src/shell/PageScrollShell.tsx`: shared fixed-header page layout primitive that fills AppShell's scroll root at `lg` (internal scrolling) and reverts to document flow at `xs`, with header/banner slots and a flex-fill body; used by Profile Build, Profile Preview, Role Registry, and both Trace Console detail views.
- `src/shell/ScrollFillPane.tsx`: shared column pane primitive that fills its parent via `flex`, `height`, or `maxHeight` at `lg` and scrolls its own content, with Stack/Box rendering and an optional sticky-sidebar mode for Trace detail right columns.
- `src/shell/BoundedScrollPane.tsx`: shared leaf list primitive that caps a scroll region at a caller-supplied `maxHeight` (optionally only at `lg`), replacing per-page ad hoc bounded-list `sx` blocks.
- `src/shell/ExpandableListSection.tsx`: shared collapse-to-newest list section that shows the latest entry with a count chip and opens the full list in a draggable floating dialog.
- `src/shell/DraggableDialog.tsx`: shared draggable floating dialog window used by `ExpandableListSection` full-list expansion.
- `src/shell/ExpandableListSection.test.tsx`: server-rendered React tests for collapse-to-newest rendering and expand-dialog behavior.
- `src/shell/AppShell.test.tsx`: server-rendered React tests for catalog/workspace shell branches, navigation, and account footer states.
- `src/trace/TraceConsoleWorkspaceView.tsx`: client-rendered Observatory Trace Console timeline for contract-validated overview data, summary strip, category filter rail, read-only event detail panel, and detail route links.
- `src/trace/TraceConsoleWorkspaceView.test.tsx`: server-rendered React tests for Trace Console overview categories, profile-build/chat detail links, and read-only guardrails.
- `src/trace/TraceConsoleProfileBuildDetailView.tsx`: client-rendered read-only Observatory Profile Build trace detail view for run steps (including a per-section agent-run chip line — strategy/rounds/stopReason plus warning-tone fallback and sectionStatus when persisted), expandable candidate/rejection summaries, provider/tool counts, an expandable per-trace provider-trace list (parseStatus plus redacted rejection reason when not parsed), workflow tool calls folded into five per-section groups (view-only fold, no write control) with a flat list for non-section skeleton rows, expandable version commits, merge/version/head state, retention, and investigation-only issues.
- `src/trace/TraceConsoleProfileBuildDetailView.test.tsx`: server-rendered React tests for Profile Build trace detail, provider-trace rejection-reason rendering, per-section agent-run fields and grouped toolcalls, unavailable states, and write-action guardrails.
- `src/trace/TraceConsoleChatDetailView.tsx`: client-rendered read-only Observatory Persona Chat trace detail view for conversation-level and message-level audit evidence, agent-run strategy/rounds/stop/fallback metadata, fallback-rate summary, bounded ordered tool-call list scrolling, and raw conversation text redacted.
- `src/trace/TraceConsoleChatDetailView.test.tsx`: server-rendered React tests for ordered tool calls, ProfileBlock usage counts, agent-run metadata, fallback-rate summary, reply-status proof, unavailable states, redaction, conversation metadata copy, and read-only guardrails.
- `src/trace/trace-console-client.ts`: fetch client for same-origin Trace Console overview, Profile Build trace detail, chat session trace detail, and chat message trace detail; options accept `requestHeaders` so server-side callers can forward the incoming session cookie; `getTraceConsoleOverview` accepts an optional `limit` query param (used by Profile Build's resume-polling-on-reload check to fetch just the latest run).
- `src/trace/trace-console-client.test.ts`: Vitest coverage for Trace Console route path construction, response parsing, profile-build detail parsing, and error envelopes.
- `src/trace/trace-console-proxy.test.ts`: Vitest coverage for Trace Console same-origin proxy forwarding and upstream typed error preservation.
- `src/trace/trace-page-base-url.ts`: server-side helpers that resolve the current Next request origin so server components call same-origin Trace Console proxy routes, plus `resolveTraceConsoleRequestHeaders` — trace SSR pages forward the incoming session cookie to those same-origin proxy calls (fixes 401 on Trace pages under auth).
- `src/workspaces/LandingAuthFacadePage.tsx`: standalone client-rendered Landing/Auth page with design-source starfield, hero, auth card, and product cards; submits register/login to `/api/auth/register`/`/api/auth/login` through `auth-client.ts`, redirects to `/workbench` on success, and shows API/validation errors inline. Google sign-in is a disabled "coming soon" affordance, not wired to an OAuth provider.
- `src/workspaces/LandingAuthFacadePage.test.tsx`: server-rendered React tests for register/login form fields, removed facade-only copy (magic-link helper text, demo error simulator), and the disabled Google affordance.
- `src/workspaces/WorkbenchLandingPage.tsx`: client-rendered Observatory workspace catalog with target-style loading, empty, API error, internally scrollable constellation card catalog, API-backed active profile commit subtitles, full-card workspace entry, title-aligned overflow rename and single delete actions, select mode, multi-select bulk delete states, and unknown labels for absent optional counts.
- `src/workspaces/WorkspaceControlPage.tsx`: client-rendered Observatory Workspace Home page that loads Product API summary state by route param and renders breadcrumb/title metadata, compact orbital workspace identity, target-proportion module cards with API-backed status pills, activity-integrated next action, and recent activity without a generic hero panel.
- `src/workspaces/workspace-home-proxy.test.ts`: Vitest coverage for same-origin Workspace Home summary proxy forwarding.
- `src/workspaces/WorkspaceModulePages.tsx`: compatibility export for the data-backed Persona Chat module page.
- `src/workspaces/WorkspaceRequiredPage.tsx`: root-level blocker page for module routes without workspace context.
- `src/workspaces/workspace-client.ts`: browser-side Workspace API client for list, create, get, home summary, rename, delete, and catalog state helpers.
- `src/workspaces/workspace-client.test.ts`: Vitest coverage for workspace API client requests, home summary reads, and catalog deletion state.
- `next.config.mjs`: Next.js config with typed routes, workspace package transpilation, and the local dev indicator disabled so it does not overlap Observatory visual QA.
- `next-env.d.ts`: Next.js generated type references.

## Implemented Business Logic

- `proxy.ts` routes `/` to `/workbench` for a validly signed, unexpired `pm_session` cookie and to `/landing` otherwise, verifying only the JWT signature/expiry (no DB call) — the Fastify API remains the real authorization boundary for every actual request.
- Defines the Workbench Landing page at `/workbench` as the Observatory workspace catalog entry point.
- `/landing` is the public Landing/Auth page: real account registration and login through `POST /api/auth/register`/`POST /api/auth/login`, redirecting to `/workbench` on success. Google sign-in is a disabled "coming soon" affordance for a later OAuth slice.
- The signed-in session is a `pm_session` httpOnly cookie (a `jose`-signed compact JWT set by the Fastify API) forwarded through the same-origin proxy; `AppShell`'s sidebar footer reads it via `GET /api/auth/session` and logs out through `POST /api/auth/logout`.
- Owns MUI/Emotion App Router SSR setup from the root layout through `AppRouterCacheProvider`, one shell `ThemeProvider`, `CssBaseline`, and Observatory dark visual tokens.
- Keeps Observatory pages inside a fixed viewport shell: the browser document is height-constrained, AppShell owns the scroll root, and dense product pages move long content into page-level panels or existing expandable dialogs.
- Lists durable workspaces through `GET /api/workspaces` and displays displayName, API-backed active profile commit metadata, stable formatted timestamps, and counts when available without exposing raw workspace ids as primary catalog copy or treating absent optional counts as zero.
- Creates workspaces through explicit user action with `POST /api/workspaces` and a `displayName` payload from the New workspace dialog.
- Enters workspace detail through the workspace card surface rather than a separate inline action button.
- Keeps per-workspace rename and single-workspace delete behind each catalog card overflow menu, with delete still requiring an in-app Observatory confirmation dialog.
- Supports visual-only select mode on Workbench Landing and deletes selected workspaces through `POST /api/workspaces/bulk-delete` after confirmation.
- Enters workspace detail at `/workspaces/[workspaceId]`, loads the workspace by route param, and shows a not-found state with a Workbench link when missing.
- Renders Observatory Workspace Home from `GET /api/workspaces/:workspaceId/home-summary`, using API-owned module statuses, next actions, and activity instead of deriving product truth from browser-local state.
- Uses the Workspace Home module summary to show API-backed module status pills on Workspace Home and optional AppShell status chips where the compact desktop rail does not show them; deep routes without module state omit chips instead of defaulting to `ready`.
- Provides workspace-scoped App Router pages for Import, Roles, Profile Build, Profile Preview, Chat, and Trace Console.
- Root-level `/import`, `/roles`, `/profile`, `/chat`, and `/trace` are blockers that send users back to the Workbench instead of acting as workspace product surfaces.
- Keeps Import workspace-scoped under `/workspaces/[workspaceId]/import`; it never creates a workspace during import.
- Supports Feishu text and canonical JSONL using the current `sourceFormat` enum values: `feishu_text` and `canonical_jsonl`.
- Keeps Import as a workspace-scoped source intake screen with segmented parser selection, upload, submit actions, and the transcript text editor in the same Product API-backed form; the paste editor is height-bounded (internal scroll after ~16 rows) so the Import source action stays reachable for long transcripts.
- Submits source import payloads to `POST /api/workspaces/:workspaceId/sources` through same-origin Next proxy routes, which forward to the Fastify Product API.
- Shows loading, success metadata, parser quality warnings, Zod/API validation failures, `API_DEPENDENCY_MISSING`, import failures, and an empty result state.
- On import success, shows filename, source status, parse status, message count, source speaker count, quality summary, and next links to workspace-scoped Roles with the imported `sourceDocumentId` query and read-only Trace without rendering raw id labels as result metadata.
- Uses read-only shell selectors for route state and Product API Workspace Home summaries so browser pages do not create product DTOs.
- Lists workspace Role Registry people as target and context roles only, showing compact displayName and note cards inside bounded panels with edit actions behind a role actions menu.
- Updates target/context role displayName and note through `PATCH /api/workspaces/:workspaceId/roles/:roleId`.
- Splits imported sources into a compact Pending source queue and Processed source history; pending sources default to filename-only rows that expand on selection, while processed history shows metadata only and explicit binding-locked state.
- Deletes pending unbound sources through `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId` after confirmation.
- Requires every active source speaker to have exactly one valid draft decision before enabling one source-level `Commit bindings` action.
- Supports the five public binding decisions: existing target, new target, existing context, new context, and other.
- Keeps active source speaker decision cards inside a bounded panel so long speaker lists do not grow the page document.
- Keeps `other` out of the Role Registry; it creates no role and is only submitted as a discard decision for the selected source speaker.
- Keeps old `/workspaces/:workspaceId/profile` links compatible through a Profile index page that links to `/profile/build` and `/profile/preview`.
- Starts Profile Build from buildable processed source history and target/context workspace roles through `POST /api/workspaces/:workspaceId/profile-builds`.
- Excludes processed source history whose canonical text has been discarded by retention cleanup from default Profile Build requests, and tells users to inspect Profile Preview or re-upload before rebuilding.
- Uses fixed P0 policy and prompt versions for the Profile Build start request so Profile Build does not introduce new free-text product inputs.
- Polls persisted Profile Build trace detail through `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` after start instead of treating the browser start response as durable truth.
- Shows data-backed Profile Build readiness for source readiness, binding readiness, target roles, context roles, and other/excluded speaker policy.
- Shows persisted Profile Build status, source documents, target roles, provider trace counts, all logical step labels/descriptions/statuses (workflow steps plus the extraction rollup and its five per-section steps), and five-domain progress without rendering raw run/source ids as primary copy.
- Explains queued, running, completed, completed_no_delta, completed_partial, failed, and cancelled Profile Build run states.
- Derives Profile Build five-domain candidate counts from durable trace `candidateDetail.summaries` when verification rows exist; empty persisted detail still renders honest empty states instead of fake claims.
- Shows candidate/rejection, merge, version, head movement, and retention summaries only when they are present in the persisted Trace detail response.
- Preserves trace `candidateDetail`, `mergeSummary`, run-scoped version/head movement rows, and retention result through the same-origin Profile Build trace proxy so later UI slices can render extracted, accepted, rejected, merged, and saved state without reading provider output as product truth.
- Returns a structured `UPSTREAM_RESPONSE_PARSE_ERROR` from the Profile Build trace proxy when a successful upstream response no longer matches the current web contract instead of surfacing an untyped Next 500.
- Loads Profile Preview data from `GET /api/workspaces/:workspaceId/profile-preview` through a same-origin proxy route and restores active heads through `POST /api/workspaces/:workspaceId/profile-preview/restore-head`.
- Renders Profile Preview at `/workspaces/:workspaceId/profile/preview` with an Observatory target-role selector, version timeline, read-model provenance panel, no-target/no-document/commit-not-found empty states, and CTAs back to Profile Build and Roles.
- Displays safe active or historical commit metadata including version number, createdAt, source document count, changed sections, and active/historical state without rendering raw commit ids or profile build run ids.
- Lets users preview historical versions without moving the active head, and restores a historical version only after a confirmation dialog that calls the Product API restore route.
- After restore success, refreshes the Profile Preview read model from the Product API instead of treating browser-local state as product truth.
- Displays the active five-domain PersonaDocument as dashboard areas: Role & Identity, Dialogue Style, Decision Logic, Relationships, and Topics.
- Keeps expanded Profile Preview fact/pattern lists and relationship/topic memory groups in bounded internal scroll regions.
- Renders RelationshipMemory as directed owner target to counterpart using backend-provided role display names, layered file-style with the counterpart `currentSummary` over append-only entries newest-first (import segment order, source-document chips, and per-entry facts/patterns/boundaries).
- Does not render `sourceSummary`, pattern `examples`, provider traces, or raw source text on Profile Preview.
- Does not allow direct PersonaDocument editing from Profile Preview, and restore only moves the active head to an existing version instead of creating or mutating a PersonaDocument.
- Does not call provider extraction, verifier, merge, version save, retention cleanup, or PersonaDocument generation from the Profile Build or Profile Preview UI.
- Loads Persona Chat contact availability from the Profile Preview read model so users can find target roles with active PersonaDocuments before chatting.
- Loads persisted Persona Chat conversations through `GET /api/workspaces/:workspaceId/persona-chat/sessions`, resolves the selected contact's latest non-deleted conversation, and avoids rendering raw commit ids as user-facing metadata.
- Lets users select a contact card directly, filters contacts by name, shows an explicit no-match state, and opens the center message thread plus composer without a separate start button.
- Starts persisted Persona Chat conversations through `POST /api/workspaces/:workspaceId/persona-chat/sessions` only when the first user message is sent and the selected target role has an active PersonaDocument.
- Renders `/workspaces/:workspaceId/chat` and `/workspaces/:workspaceId/chat/:sessionId` through the same split thread and Memory Context component from conversation detail, message list, response-status, role, active PersonaDocument metadata, and Trace Console profile-read evidence.
- Sends ordinary user-authored chat messages through `POST /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages`; the browser authors only `messageText`.
- Polls Product API-backed response status while user messages are pending, and never creates browser-local Persona Agent replies.
- Displays persisted user messages and a durable pending Persona Agent reply state after send or refresh, without generating or synthesizing Persona Agent replies in the browser.
- Keeps the Chat composer fixed outside the message timeline scroll area, auto-scrolls initial and near-bottom message updates to the latest durable message, and preserves the reader's manual scroll position when reviewing older messages.
- Displays worker-persisted Persona Agent replies after refresh or status reload when durable `persona_chat_messages` and `persona_chat_traces` rows exist.
- Shows a non-blocking warning when a Persona Agent reply is unusually long for one turn so reviewers can inspect Trace before relying on it.
- Displays persisted Persona Agent reply status chips for `answered`, `needs_clarification`, and `insufficient_profile`; the web UI does not infer or overwrite `replyStatus`.
- Shows four collapsible Memory Context blocks: Reply status, Memory used, Active version, and Import chat into memory; memory-section chips are derived from Trace Console profile-read evidence and absent data renders explicit empty states.
- Adds a secondary message-level `Open Trace` link for completed Persona Chat replies when durable trace evidence exists.
- Shows `Import chat into memory` as an explicit Memory Context entry with owner selection, confirmation, and success state while keeping execution on the existing API/client wiring rather than a second chat page composition; the user-message-only policy is enforced by the API/worker and restated in the confirmation dialog rather than as always-visible panel copy.
- Does not generate Persona Chat replies, proactive messages, or provider-backed chat content from the web UI; generation is owned by the `chat-response` worker.
- Adds `/workspaces/[workspaceId]/trace` as a data-backed read-only Observatory event timeline for imports, binding, role classification, profile builds, provider/tool calls, merge/version/head state, Persona Chat sessions, queues, workers, and trace issues.
- Keeps Trace Console overview filtering and detail drawer state browser-local only for navigation/readability; it does not create product truth or mutate trace rows.
- Links Trace Console Profile Build events to `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` and Persona Chat events to session-level chat trace detail.
- Adds `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` as a read-only Profile Build trace detail route that renders run steps, candidate/rejection summaries, provider/tool counts, merge/version/head state, retention cleanup, redacted warnings, and investigation-only issues from persisted trace rows.
- Adds `/workspaces/[workspaceId]/trace/chat/[sessionId]` as a read-only Persona Chat trace detail route for conversation metadata, secondary identifiers, message counts, tool-call counts, trace counts, fallback rate, ProfileBlock usage counts, agent-run metadata, and reply-status audit summary.
- Adds `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]` as a read-only Persona Chat message trace detail route that shows selected message row metadata, saved Persona Agent reply metadata, ProfileBlock usage counts, tool calls in order, agent strategy/rounds/stop/fallback fields, reply-status tool output, final response provider summary, saved replyStatus, and status-order proof without raw conversation text.
- Validates Trace Console API responses with `@persona-memory/contracts` before rendering persisted read models.
- Avoids `/test` routes, rerun buttons, transcript import actions, manual DTO builders, and keeps Trace Console read-only; the transcript import write action exists only in the Chat page Memory Context panel.
- Keeps Trace detail variable-length evidence read-only and contained with bounded scroll regions or the existing expandable dialog pattern.

## Dependencies

- `@persona-memory/contracts` for Trace Console, Role Registry, and Auth response validation.
- `jose` for edge-safe `pm_session` cookie signature/expiry verification in `proxy.ts`.
- `next`, `react`, and `react-dom` for the App Router runtime.
- `@mui/material`, `@mui/icons-material`, `@mui/material-nextjs`, `@emotion/cache`, `@emotion/react`, and `@emotion/styled` for the UI shell and App Router style cache integration.
- `playwright` for the Workbench Landing hydration browser check, viewport-fit browser check, Phase 5 Persona Chat LangChain runtime browser validation, and LLM merge trace browser validation.
- `@types/react` and `@types/react-dom` for TSX typechecking.

## Consumers

- Root `pnpm web:check` runs `next build` for this module.
- Root local runtime commands start Web through `pnpm dev:web`, verify `/`, and keep `PERSONA_MEMORY_API_BASE_URL` pointed at the local Product API.
- Root `pnpm web:hydration-check` runs the no-extension browser hydration check against a running web server. Set `PERSONA_SIMULATE_HTML_EXTENSION_ATTR=1` to inject the immersive-translate html attribute before hydration.
- `pnpm --filter @persona-memory/web exec tsx scripts/check-p5-chat-langchain-runtime.ts` runs the Phase 5 Persona Chat browser validation against a restarted local stack. Set `PERSONA_P5_WORKSPACE_ID`, `PERSONA_P5_TARGET_ROLE_ID`, and `PERSONA_P5_HISTORY_SESSION_ID` to the seeded validation rows.
- `pnpm --filter @persona-memory/web exec tsx scripts/check-llm-merge-trace.ts` runs the LLM merge trace browser validation (register, double import/build, Trace Console evidence for LLM merge and no_delta) against a running local stack.
- `pnpm --filter @persona-memory/web viewport:check` runs the viewport-fit check against a running web server. Set `PERSONA_CHECK_WORKSPACE_ID`, `PERSONA_CHECK_CHAT_SESSION_ID`, `PERSONA_CHECK_CHAT_USER_MESSAGE_ID`, and `PERSONA_CHECK_PROFILE_BUILD_RUN_ID` to force specific real routes; otherwise the script discovers the first workspace and checks available workspace-level routes. Set `PERSONA_CHECK_MAIN_SCROLL=1` to fail on AppShell main overflow instead of reporting it diagnostically.
- Root `pnpm typecheck` and `pnpm lint` include this module.
- Root `pnpm test` includes the import client and render tests.
- The Product API `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/session` endpoints supply the Landing/Auth page and the shared shell's account footer through same-origin proxy routes; every workspace-scoped Product API route now also requires this session (or the eval-harness service-account bearer token) and rejects a foreign workspace id with a 404, so every workspace-scoped client below is implicitly session-scoped too.
- The Product API `GET /api/workspaces`, `POST /api/workspaces`, `POST /api/workspaces/bulk-delete`, `GET /api/workspaces/:workspaceId`, `GET /api/workspaces/:workspaceId/home-summary`, `PATCH /api/workspaces/:workspaceId`, `DELETE /api/workspaces/:workspaceId`, and `POST /api/workspaces/:workspaceId/sources` endpoints supply the Workbench, Workspace Home, and Import pages through same-origin proxy routes.
- The Product API `GET /api/workspaces/:workspaceId/sources`, `GET /api/workspaces/:workspaceId/roles`, `PATCH /api/workspaces/:workspaceId/roles/:roleId`, `GET /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers`, `PUT /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers/:sourceSpeakerId/binding-draft`, `POST /api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings`, and `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId` endpoints supply the workspace Role Registry through same-origin proxy routes.
- The Product API `POST /api/workspaces/:workspaceId/profile-builds` endpoint supplies the workspace Profile Build start action through a same-origin proxy route.
- The Product API `GET /api/workspaces/:workspaceId/profile-preview` and `POST /api/workspaces/:workspaceId/profile-preview/restore-head` endpoints supply the workspace Profile Preview dashboard and restore command through same-origin proxy routes.
- The Product API `POST /api/workspaces/:workspaceId/persona-chat/sessions` endpoint supplies the workspace Persona Chat session start action through a same-origin proxy route.
- The Product API `GET /api/workspaces/:workspaceId/trace`, `GET /api/workspaces/:workspaceId/trace/chat/:sessionId`, and `GET /api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` endpoints supply Trace Console overview and Persona Chat trace detail through same-origin proxy routes.
- The Product API `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` endpoint supplies persisted Profile Build trace detail through a same-origin explainability proxy route.
- Future product UI slices will add proactive behavior and additional Trace Console detail surfaces on this shell.

## Local Import Workflow

Preferred role commands:

- `pnpm local:dev:start` starts Docker dependencies, applies migrations, and starts API, Web, and Worker without creating test data.
- `pnpm local:test-user:start` starts the stack, creates one test workspace, writes `runtime/dev-state/test-user.json`, and prints the workspace URL.
- `pnpm local:test:restart` restarts repo-managed app processes without clearing workspaces.
- `pnpm local:integration:reset-start -- --yes` clears local Docker volumes, restarts the stack, and verifies empty workspace/queue/object-store state.

Manual equivalent:

1. Start dependencies with `docker compose up -d postgres redis minio`, then initialize MinIO with `docker compose --profile setup up minio-init`.
2. Apply migrations with `npx -y pnpm@9.15.4 db:migrate`.
3. Start the API with `npx -y pnpm@9.15.4 --filter @persona-memory/api dev`.
4. Start web with `npx -y pnpm@9.15.4 dev:web`.
5. Open `http://127.0.0.1:3000`, create or enter a workspace, open Import from the workspace sidebar, upload or paste a Feishu text transcript, and submit. Import uses the selected workspace id from `/workspaces/[workspaceId]/import`.
6. Click `Go to Roles` from the import result, verify the imported source appears under Pending sources, assign one valid decision for each source speaker, commit bindings, and confirm the source moves to Processed sources / Source history.
7. Open Profile Build, confirm the processed source and target people are listed, start Profile Build, and verify persisted run detail, the explained steps (workflow steps plus the extraction rollup and its five per-section steps), and five-domain empty progress appear.
8. After a build completes with a saved PersonaDocument, open Profile Preview, select a target role, and verify the five-domain dashboard and commit metadata render without raw source text.
