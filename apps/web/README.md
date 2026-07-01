# apps/web

Status: UI Migration Phase 6 Trace Console overview and detail.

## Code Files

- `app/layout.tsx`: root App Router document layout, MUI App Router cache provider, shell theme provider, baseline styles, and narrow extension-safe html hydration suppression.
- `app/providers.tsx`: client-side provider boundary for `AppRouterCacheProvider`, shell `ThemeProvider`, and `CssBaseline` so the server layout does not pass non-serializable MUI theme functions to client components.
- `app/page.tsx`: Workbench Landing route with workspace catalog entry point.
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
- `app/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/speaker-bindings/route.ts`: same-origin Next proxy for Product API source speaker binding confirmation.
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
- `app/workspaces/[workspaceId]/chat/[sessionId]/page.tsx`: workspace-scoped durable Persona Chat session detail route with persisted message list and composer.
- `app/workspaces/[workspaceId]/trace/page.tsx`: workspace-scoped Trace Console page backed by Product API read models.
- `app/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]/page.tsx`: workspace-scoped read-only Profile Build trace detail route.
- `app/workspaces/[workspaceId]/trace/chat/[sessionId]/page.tsx`: workspace-scoped read-only Persona Chat session trace detail route.
- `app/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]/page.tsx`: workspace-scoped read-only Persona Chat message trace detail route.
- `app/globals.css`: global document and base link styles.
- `src/index.ts`: public exports for shell code.
- `src/chat/PersonaChatPage.tsx`: client-rendered Persona Chat entry page that lists target roles with active PersonaDocuments, loads durable session history, starts durable chat sessions, and links primary next action to the chat session detail page.
- `src/chat/PersonaChatPage.test.tsx`: server-rendered React tests for target discovery, active/no-profile states, durable session history, started session display, and API errors.
- `src/chat/PersonaChatSessionPage.tsx`: client-rendered durable Persona Chat session detail page that loads session detail, messages, response statuses, Trace Console status proof, and import owner roles; sends user messages; polls pending replies from Product API; renders a split thread/memory context layout; displays backend-produced reply status chips; and offers explicit chat transcript import into source/Profile Build workflow for non-empty sessions.
- `src/chat/PersonaChatSessionPage.test.tsx`: server-rendered React tests for empty sessions, pending user-message state, backend-produced reply status chips, persisted persona replies, Trace Console status proof, explicit import action states, and API errors.
- `src/chat/persona-chat-client.ts`: contract-backed Persona Chat API client for session list/detail/start, workspace role owner selection, message list/send, response status, and explicit transcript import.
- `src/chat/persona-chat-client.test.ts`: Vitest coverage for Persona Chat route path construction, session/detail/message/status/import request parsing, payloads, and error envelopes.
- `src/chat/persona-chat-import-proxy.test.ts`: Vitest coverage for the same-origin transcript import proxy route.
- `src/import/ImportConversationPage.tsx`: client-rendered MUI Import workflow for a route-param workspace with Observatory source intake, segmented parser selection, upload/paste input, loading, success, validation, dependency, quality warning, and failure states.
- `src/import/ImportConversationPage.test.tsx`: server-rendered React tests for Workbench Landing, workspace detail, scoped Import, root blocker pages, target-state source intake/result panels, result links, quality warnings, dependency errors, and Trace non-import surface.
- `src/import/import-api-proxy.ts`: server-side Next route proxy helper for forwarding same-origin JSON API requests to the Fastify Product API.
- `src/import/import-client.ts`: contract-backed scoped import payload, API submission, response parsing, and error-state helpers.
- `src/import/import-client.test.ts`: Vitest coverage for scoped import payload submission, API dependency error mapping, and client validation.
- `src/profile/ProfileBuildPage.tsx`: client-rendered MUI Profile Build page for data-backed build readiness, buildable processed source scope, target/context/other participation copy, build start, persisted run polling, seven-step timeline, five-domain progress, candidate/rejection summaries, merge/version/retention summaries, redacted provider/error state, retention-discarded source guidance, and links to the read-only Profile Build trace detail route.
- `src/profile/ProfileBuildPage.test.tsx`: server-rendered React tests for Profile Build readiness, empty, discarded-source, persisted explainability, completed/no-delta/failed states, route index, and API error states.
- `src/profile/ProfilePreviewPage.tsx`: client-rendered MUI Profile Preview dashboard for target selection, active/historical version metadata, version timeline preview, restore confirmation, empty states, and five-domain PersonaDocument display.
- `src/profile/ProfilePreviewPage.test.tsx`: server-rendered React tests for Profile Preview target selector, empty states, active five-domain dashboard, version timeline restore dialog, directed relationship rendering, and raw-source/raw-id suppression.
- `src/profile/ProfileRouteIndexPage.tsx`: compatibility page for old workspace `/profile` links with navigation to split Build and Preview routes.
- `src/profile/profile-build-client.ts`: contract-backed Profile Build API client for source/role read models, buildable default build request construction, build start submission, and persisted trace detail loading.
- `src/profile/profile-build-client.test.ts`: Vitest coverage for Profile Build API requests, persisted trace detail requests, default scope construction, discarded-source exclusion, and dependency error mapping.
- `src/profile/profile-build-explainability.ts`: adapter that preserves persisted Trace Console detail and adds seven logical step views plus five-domain progress derived from durable candidate summaries when present.
- `src/profile/profile-build-explainability.test.ts`: Vitest coverage for step expansion, candidate-backed domain progress, empty progress, and polling status selection.
- `src/profile/profile-build-trace-proxy.test.ts`: Vitest coverage for the Next trace detail proxy, Fastify route reuse, response preservation, and missing-run error pass-through.
- `src/profile/profile-preview-client.ts`: contract-backed Profile Preview API client, target/commit query path builder, and restore-head command helper.
- `src/profile/profile-preview-client.test.ts`: Vitest coverage for Profile Preview API path construction, restore payloads, response parsing, and error envelope mapping.
- `src/roles/RoleRegistryPage.tsx`: client-rendered MUI Role Registry for target/context people, role display-field editing, pending source queue, processed source history, pending source deletion, and full-source speaker binding decisions using shared role-class, source-card, processed-source, and decision-control primitives.
- `src/roles/RoleRegistryPage.test.tsx`: server-rendered React and helper tests for target/context registry rendering, shared primitive markers, source history split, processed-source lock state, five-decision speaker binding, and legacy action removal.
- `src/roles/role-binding-client.ts`: contract-backed Role Registry API client for source summaries, roles, role updates, source speakers, binding confirmation, and pending source deletion.
- `src/roles/role-binding-client.test.ts`: Vitest coverage for Role Registry API requests, pending source selection fallback, role updates, pending source deletion, binding submission, and API dependency errors.
- `scripts/check-hydration.ts`: Playwright browser check that loads `/`, fails on React hydration mismatch console/page errors, and verifies Emotion style tags are not inserted into `body`.
- `src/shell/AppShell.tsx`: shared MUI app frame, catalog/workspace navigation, Product API module status chips, Back to Workbench control, and mobile route controls.
- `src/shell/read-model.ts`: read-only catalog and workspace-scoped shell route selectors with optional Workspace Home module status binding.
- `src/shell/theme.ts`: fixed dark MUI theme tokens for the target-state operational shell.
- `src/trace/TraceConsoleWorkspaceView.tsx`: client-rendered MUI Observatory timeline for contract-validated Trace Console overview data, category filters, read-only event detail drawer, and detail route links.
- `src/trace/TraceConsoleWorkspaceView.test.tsx`: server-rendered React tests for Trace Console overview categories, profile-build/chat detail links, and read-only guardrails.
- `src/trace/TraceConsoleProfileBuildDetailView.tsx`: client-rendered read-only Profile Build trace detail view for run steps, candidate/rejection summaries, provider/tool counts, merge/version/head state, retention, and investigation-only issues.
- `src/trace/TraceConsoleProfileBuildDetailView.test.tsx`: server-rendered React tests for Profile Build trace detail, unavailable states, and write-action guardrails.
- `src/trace/TraceConsoleChatDetailView.tsx`: client-rendered read-only Persona Chat trace detail view for session-level and message-level audit evidence with raw conversation text redacted.
- `src/trace/TraceConsoleChatDetailView.test.tsx`: server-rendered React tests for ordered tool calls, ProfileBlock usage counts, reply-status proof, unavailable states, redaction, and read-only guardrails.
- `src/trace/trace-console-client.ts`: fetch client for same-origin Trace Console overview, Profile Build trace detail, chat session trace detail, and chat message trace detail.
- `src/trace/trace-console-client.test.ts`: Vitest coverage for Trace Console route path construction, response parsing, profile-build detail parsing, and error envelopes.
- `src/trace/trace-console-proxy.test.ts`: Vitest coverage for Trace Console same-origin proxy forwarding and upstream typed error preservation.
- `src/trace/trace-page-base-url.ts`: server-side helper that resolves the current Next request origin so server components call same-origin Trace Console proxy routes.
- `src/workspaces/WorkbenchLandingPage.tsx`: client-rendered workspace catalog with loading, empty, API error, create, rename, enter, single delete, and multi-select bulk delete states.
- `src/workspaces/WorkspaceControlPage.tsx`: client-rendered Workspace Home page that loads Product API summary state by route param and renders module cards, next action, counts, and activity.
- `src/workspaces/workspace-home-proxy.test.ts`: Vitest coverage for same-origin Workspace Home summary proxy forwarding.
- `src/workspaces/WorkspaceModulePages.tsx`: compatibility export for the data-backed Persona Chat module page.
- `src/workspaces/WorkspaceRequiredPage.tsx`: root-level blocker page for module routes without workspace context.
- `src/workspaces/workspace-client.ts`: browser-side Workspace API client for list, create, get, home summary, rename, delete, and catalog state helpers.
- `src/workspaces/workspace-client.test.ts`: Vitest coverage for workspace API client requests, home summary reads, and catalog deletion state.
- `next.config.mjs`: Next.js config with typed routes.
- `next-env.d.ts`: Next.js generated type references.

## Implemented Business Logic

- Defines the Workbench Landing page at `/` as the workspace catalog entry point.
- Owns MUI/Emotion App Router SSR setup from the root layout through `AppRouterCacheProvider`, one shell `ThemeProvider`, and `CssBaseline`.
- Lists durable workspaces through `GET /api/workspaces` and displays id, displayName, createdAt, updatedAt, lastActivityAt, and counts when available.
- Creates workspaces through explicit user action with `POST /api/workspaces` and a `displayName` payload.
- Supports in-memory multi-select on Workbench Landing and deletes selected workspaces through `POST /api/workspaces/bulk-delete` after confirmation.
- Enters workspace detail at `/workspaces/[workspaceId]`, loads the workspace by route param, and shows a not-found state with a Workbench link when missing.
- Renders Workspace Home from `GET /api/workspaces/:workspaceId/home-summary`, using API-owned module counts/statuses, next actions, and activity instead of deriving product truth from browser-local state.
- Uses the Workspace Home module summary to show AppShell navigation status chips for Import, Roles, Profile Build, Profile Preview, Chat, and Trace.
- Provides workspace-scoped App Router pages for Import, Roles, Profile Build, Profile Preview, Chat, and Trace Console.
- Root-level `/import`, `/roles`, `/profile`, `/chat`, and `/trace` are blockers that send users back to the Workbench instead of acting as workspace product surfaces.
- Keeps Import workspace-scoped under `/workspaces/[workspaceId]/import`; it never creates a workspace during import.
- Supports Feishu text and canonical JSONL using the current `sourceFormat` enum values: `feishu_text` and `canonical_jsonl`.
- Keeps Import as a workspace-scoped source intake screen with segmented parser selection, upload, submit actions, and the transcript text editor in the same Product API-backed form.
- Submits source import payloads to `POST /api/workspaces/:workspaceId/sources` through same-origin Next proxy routes, which forward to the Fastify Product API.
- Shows loading, success metadata, parser quality warnings, Zod/API validation failures, `API_DEPENDENCY_MISSING`, import failures, and an empty result state.
- On import success, shows filename, source status, parse status, message count, source speaker count, quality summary, and next links to workspace-scoped Roles with the imported `sourceDocumentId` query and read-only Trace without rendering raw id labels as result metadata.
- Uses read-only shell selectors for route state and Product API Workspace Home summaries so browser pages do not create product DTOs.
- Lists workspace Role Registry people as target and context roles only, including displayName, note, createdAt, and updatedAt.
- Updates target/context role displayName and note through `PATCH /api/workspaces/:workspaceId/roles/:roleId`.
- Splits imported sources into Pending source queue and Processed source history, with processed history showing metadata only and explicit binding-locked state.
- Deletes pending unbound sources through `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId` after confirmation.
- Requires every active source speaker to have exactly one valid draft decision before enabling one source-level `Commit bindings` action.
- Supports the five public binding decisions: existing target, new target, existing context, new context, and other.
- Keeps `other` out of the Role Registry; it creates no role and is only submitted as a discard decision for the selected source speaker.
- Keeps old `/workspaces/:workspaceId/profile` links compatible through a Profile index page that links to `/profile/build` and `/profile/preview`.
- Starts Profile Build from buildable processed source history and target/context workspace roles through `POST /api/workspaces/:workspaceId/profile-builds`.
- Excludes processed source history whose canonical text has been discarded by retention cleanup from default Profile Build requests, and tells users to inspect Profile Preview or re-upload before rebuilding.
- Uses fixed P0 policy and prompt versions for the Profile Build start request so Profile Build does not introduce new free-text product inputs.
- Polls persisted Profile Build trace detail through `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` after start instead of treating the browser start response as durable truth.
- Shows data-backed Profile Build readiness for source readiness, binding readiness, target roles, context roles, and other/excluded speaker policy.
- Shows persisted Profile Build status, source documents, target roles, provider trace counts, all seven logical step labels/descriptions/statuses, and five-domain progress without rendering raw run/source ids as primary copy.
- Explains queued, running, completed, completed_no_delta, failed, and cancelled Profile Build run states.
- Derives Profile Build five-domain candidate counts from durable trace `candidateDetail.summaries` when verification rows exist; empty persisted detail still renders honest empty states instead of fake claims.
- Shows candidate/rejection, merge, version, head movement, and retention summaries only when they are present in the persisted Trace detail response.
- Preserves trace `candidateDetail`, `mergeSummary`, run-scoped version/head movement rows, and retention result through the same-origin Profile Build trace proxy so later UI slices can render extracted, accepted, rejected, merged, and saved state without reading provider output as product truth.
- Returns a structured `UPSTREAM_RESPONSE_PARSE_ERROR` from the Profile Build trace proxy when a successful upstream response no longer matches the current web contract instead of surfacing an untyped Next 500.
- Loads Profile Preview data from `GET /api/workspaces/:workspaceId/profile-preview` through a same-origin proxy route and restores active heads through `POST /api/workspaces/:workspaceId/profile-preview/restore-head`.
- Renders Profile Preview at `/workspaces/:workspaceId/profile/preview` with a target-role selector, version timeline, no-target/no-document/commit-not-found empty states, and CTAs back to Profile Build and Roles.
- Displays safe active or historical commit metadata including version number, createdAt, source document count, changed sections, and active/historical state without rendering raw commit ids or profile build run ids.
- Lets users preview historical versions without moving the active head, and restores a historical version only after a confirmation dialog that calls the Product API restore route.
- After restore success, refreshes the Profile Preview read model from the Product API instead of treating browser-local state as product truth.
- Displays the active five-domain PersonaDocument as dashboard areas: Role & Identity, Dialogue Style, Decision Logic, Relationships, and Topics.
- Renders RelationshipMemory as directed owner target to counterpart using backend-provided role display names.
- Does not render `sourceSummary`, pattern `examples`, provider traces, or raw source text on Profile Preview.
- Does not allow direct PersonaDocument editing from Profile Preview, and restore only moves the active head to an existing version instead of creating or mutating a PersonaDocument.
- Does not call provider extraction, verifier, merge, version save, retention cleanup, or PersonaDocument generation from the Profile Build or Profile Preview UI.
- Loads Persona Chat target availability from the Profile Preview read model so users can find target roles with active PersonaDocuments before starting a session.
- Loads Persona Chat landing session history through `GET /api/workspaces/:workspaceId/persona-chat/sessions`, displays target names and active version labels, and avoids rendering raw commit ids as user-facing metadata.
- Starts durable Persona Chat sessions through `POST /api/workspaces/:workspaceId/persona-chat/sessions` only when the selected target role has an active PersonaDocument.
- Shows `Open Chat` as the primary post-start action and opens `/workspaces/:workspaceId/chat/:sessionId`.
- Renders `/workspaces/:workspaceId/chat/:sessionId` as a split thread and memory/status surface from durable session detail, message list, response-status, role, and Trace Console APIs.
- Sends ordinary user-authored chat messages through `POST /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages`; the browser authors only `messageText`.
- Polls Product API-backed response status while user messages are pending, and never creates browser-local Persona Agent replies.
- Displays persisted user messages and a durable pending Persona Agent reply state after send or refresh, without generating or synthesizing Persona Agent replies in the browser.
- Displays worker-persisted Persona Agent replies after refresh or status reload when durable `persona_chat_messages` and `persona_chat_traces` rows exist.
- Displays backend/tool-produced Persona Agent reply status chips for `answered`, `needs_clarification`, and `insufficient_profile`; the web UI does not infer or overwrite `replyStatus`.
- Shows compact Trace Console proof for reply-status order, saved status matching tool output, ProfileBlock usage counts, and profile-read tool-call counts without rendering raw ProfileBlock or commit ids.
- Adds a secondary message-level `Open Trace` link for completed Persona Chat replies when durable trace evidence exists.
- Shows `Import this chat to memory` only for non-empty chat sessions, requires a data-backed non-agent memory owner role, explains that ordinary chat does not update memory automatically, and calls `POST /api/workspaces/:workspaceId/chat-transcript-imports` only after confirmation.
- On chat transcript import success, shows the `agent_chat_transcript` kind, queued Profile Build state, transcript message count, import policy, and links to Profile Build and Trace without rendering raw source document ids or profile build run ids as user-facing metadata.
- Does not generate Persona Chat replies, proactive messages, or provider-backed chat content from the web UI; generation is owned by the `chat-response` worker.
- Adds `/workspaces/[workspaceId]/trace` as a data-backed read-only Observatory event timeline for imports, binding, role classification, profile builds, provider/tool calls, merge/version/head state, Persona Chat sessions, queues, workers, and trace issues.
- Keeps Trace Console overview filtering and detail drawer state browser-local only for navigation/readability; it does not create product truth or mutate trace rows.
- Links Trace Console Profile Build events to `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` and Persona Chat events to session-level chat trace detail.
- Adds `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` as a read-only Profile Build trace detail route that renders run steps, candidate/rejection summaries, provider/tool counts, merge/version/head state, retention cleanup, redacted warnings, and investigation-only issues from persisted trace rows.
- Adds `/workspaces/[workspaceId]/trace/chat/[sessionId]` as a read-only Persona Chat session trace detail route for session metadata, secondary identifiers, message counts, tool-call counts, trace counts, ProfileBlock usage counts, and reply-status audit summary.
- Adds `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]` as a read-only Persona Chat message trace detail route that shows selected message row metadata, saved Persona Agent reply metadata, ProfileBlock usage counts, tool calls in order, reply-status tool output, final response provider summary, saved replyStatus, and status-order proof without raw conversation text.
- Validates Trace Console API responses with `@persona-memory/contracts` before rendering persisted read models.
- Avoids `/test` routes, rerun buttons, transcript import actions, manual DTO builders, and keeps Trace Console read-only; the transcript import write action exists only on the chat session page.

## Dependencies

- `@persona-memory/contracts` for Trace Console and Role Registry response validation.
- `next`, `react`, and `react-dom` for the App Router runtime.
- `@mui/material`, `@mui/icons-material`, `@mui/material-nextjs`, `@emotion/cache`, `@emotion/react`, and `@emotion/styled` for the UI shell and App Router style cache integration.
- `playwright` for the Workbench Landing hydration browser check.
- `@types/react` and `@types/react-dom` for TSX typechecking.

## Consumers

- Root `pnpm web:check` runs `next build` for this module.
- Root local runtime commands start Web through `pnpm dev:web`, verify `/`, and keep `PERSONA_MEMORY_API_BASE_URL` pointed at the local Product API.
- Root `pnpm web:hydration-check` runs the no-extension browser hydration check against a running web server. Set `PERSONA_SIMULATE_HTML_EXTENSION_ATTR=1` to inject the immersive-translate html attribute before hydration.
- Root `pnpm typecheck` and `pnpm lint` include this module.
- Root `pnpm test` includes the import client and render tests.
- The Product API `GET /api/workspaces`, `POST /api/workspaces`, `POST /api/workspaces/bulk-delete`, `GET /api/workspaces/:workspaceId`, `GET /api/workspaces/:workspaceId/home-summary`, `PATCH /api/workspaces/:workspaceId`, `DELETE /api/workspaces/:workspaceId`, and `POST /api/workspaces/:workspaceId/sources` endpoints supply the Workbench, Workspace Home, and Import pages through same-origin proxy routes.
- The Product API `GET /api/workspaces/:workspaceId/sources`, `GET /api/workspaces/:workspaceId/roles`, `PATCH /api/workspaces/:workspaceId/roles/:roleId`, `GET /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers`, `POST /api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings`, and `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId` endpoints supply the workspace Role Registry through same-origin proxy routes.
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
7. Open Profile Build, confirm the processed source and target people are listed, start Profile Build, and verify persisted run detail, seven explained steps, and five-domain empty progress appear.
8. After a build completes with a saved PersonaDocument, open Profile Preview, select a target role, and verify the five-domain dashboard and commit metadata render without raw source text.
