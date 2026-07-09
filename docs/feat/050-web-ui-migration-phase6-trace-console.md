---
type: feat
scope: web
layers: [web]
status: completed
date: 2026-07-01
---

# Task 050 Summary: UI Migration Phase 6 Trace Console Observatory

Date: 2026-07-01

## Scope

Implemented `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s7.md`.

This task replaces the Trace Console overview, profile-build trace entry, and Persona Chat trace detail composition with a target-state Observatory-style read-only audit surface. It preserves Product API, repository, and Postgres-backed truth. It does not add browser-local product truth, feature flags, alternate legacy routes, placeholder product state, or prototype DOM/CSS/local mutation logic from `docs/reference/UI_design/`.

## Source Gate

- `pwd`: `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`
- Branch: `0630_v10_s2`
- Required source packages were present: `docs/reference/UI_design/`, `docs/core/`, `docs/persona_memory_v10/product/`, and `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s7.md`.
- App stack matched the PersonaMemory v10 repository shape: `apps/web`, `apps/api`, `apps/worker`, `packages/contracts`, `packages/db`, `packages/persona-core`, and `packages/deepagent-runtime`.

## Trace Overview

- Kept `/workspaces/:workspaceId/trace` as the active Trace Console route.
- Replaced the old section-card overview with a data-backed Observatory timeline built from the existing Trace Console overview DTO.
- Added read-only timeline filters for import, binding, role classification, profile build, provider/tool calls, merge/version/head, chat, queue/worker, and issues.
- Added a read-only detail drawer that opens from persisted timeline rows without mutating Product API state.
- Added workspace-scoped navigation links from profile-build events to `/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` and from chat events to `/workspaces/:workspaceId/trace/chat/:sessionId`.

## Profile Build Trace Detail

- Added `/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`.
- Added a web client function for `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`.
- Rendered run summary, run steps, five-domain progress, candidate/rejection summary, provider/tool-call counts, merge/version/head state, retention outcome, and issues/warnings from the persisted explainability response.
- Kept the page read-only: no replay, repair, rerun, manual DTO, or PersonaDocument editor controls.

## Persona Chat Trace Detail

- Kept `/workspaces/:workspaceId/trace/chat/:sessionId` and `/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` backed by the existing Trace Console API.
- Replaced raw conversation rendering with redacted message metadata and explicit "conversation text redacted" copy.
- Rendered ProfileBlock count, ordered tool-call count, target-role count, persona-commit count, and reply-status proof without surfacing raw chat text or raw ProfileBlock ids as primary UI.
- Redacted text/prompt/message-like payload keys and id-like summary keys from tool summary rendering.
- Kept the page read-only: no chat import, long-term memory write, replay, repair, rerun, or manual DTO controls.

## Documentation And Postman

- Updated `apps/web/README.md` for the new Trace overview, profile-build trace detail route, chat trace redaction behavior, tests, and consumers.
- Added `docs/persona_memory_v10/ui/screen_to_contract_matrix.md` for the Phase 6 Trace screens and Product API contracts.
- Created `docs/logs/postman/version/202607012321-ui-migration-phase6-trace-console.json` by copying `docs/logs/postman/root.json` and adding generic-variable smoke cases for Trace overview, profile-build trace detail, Persona Chat session trace detail, and Persona Chat message trace detail.
- Updated `docs/logs/postman/README.md` with the Phase 6 collection entry.
- The Postman collection stores no provider keys, bearer tokens, DB URLs, Redis URLs, raw source text, or private runtime data.

## Tests

- TDD/focused tests:
  - `npx -y pnpm@9.15.4 vitest run apps/web/src/trace/trace-console-client.test.ts apps/web/src/trace/TraceConsoleWorkspaceView.test.tsx apps/web/src/trace/TraceConsoleChatDetailView.test.tsx apps/web/src/trace/TraceConsoleProfileBuildDetailView.test.tsx`: first failed before implementation, then passed with 4 files and 11 tests.
- Full validation:
  - `npx -y pnpm@9.15.4 typecheck`: pass.
  - `npx -y pnpm@9.15.4 test`: pass, 45 files and 270 tests.
  - `npx -y pnpm@9.15.4 lint`: pass.
  - `npx -y pnpm@9.15.4 web:check`: pass.
  - `jq empty docs/logs/postman/version/202607012321-ui-migration-phase6-trace-console.json`: pass.
  - `git diff --check`: pass before the task summary was added; final diff check is repeated before commit.

## Runtime Smoke

- Provider gate:
  - `.env.local` contained `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` without printing the secret value.
  - `npx -y pnpm@9.15.4 local:provider:check`: pass, provider returned HTTP 200 and status `completed`.
- Local runtime:
  - `npx -y pnpm@9.15.4 local:test:restart`: pass; Docker dependencies, API, Web, and Worker restarted.
  - `GET http://127.0.0.1:8787/api/workspaces/:workspaceId/trace`: returned persisted imports, profile-build runs, chat sessions, queue/worker runs, and issues.
  - `GET http://127.0.0.1:8787/api/workspaces/:workspaceId/trace/chat/:sessionId`: returned persisted messages, tool calls, traces, and reply-status audit.
- Browser smoke:
  - In-app browser loaded `/workspaces/:workspaceId/trace` and verified the Trace Console title, Observatory event timeline, category filters, persisted event rows, profile-build trace links, chat trace links, and read-only detail drawer.
  - In-app browser loaded `/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` and verified Profile Build Trace, Provider/tool calls, Merge/version/head, and no replay/repair/rerun/manual DTO/editor controls.
  - In-app browser loaded `/workspaces/:workspaceId/trace/chat/:sessionId` and verified Persona Chat Session Trace, ProfileBlocks and trace facts, conversation redaction, and no raw smoke message/reply text or chat import/write controls.
  - Fresh in-app browser console had no warnings or errors after the invalid MUI nesting fix.
  - Headless Chrome mobile viewport `390x844` verified no horizontal overflow on Trace overview, profile-build trace detail, or chat trace detail; raw chat text and decommissioned controls were absent.
  - The only remaining mobile console item was the pre-existing app-shell `/favicon.ico` 404; no Trace page response failed and no hydration/page error remained.

## Drift Scan

- `rg -n "/test|manual DTO|manualDto|fixture builder|EvidenceRef|ObservationRecord|PersonaDocument" apps packages docs/core docs/persona_memory_v10 -i`: expected historical prompt/docs/test hits; no Phase 6 active Trace implementation creates `/test`, manual DTO builders, EvidenceRef editors, ObservationRecord builders, or PersonaDocument editors.
- `rg -n "method: ['\"]POST|\\.post\\(|\\.delete\\(|\\.patch\\(|repair|replay|rerun|manual DTO|workflow write|Import this chat|manualDto|fixture builder|/test" apps/web/src/trace 'apps/web/app/workspaces/[workspaceId]/trace' -g '*.ts' -g '*.tsx' -i`: only negative test assertions; no active Trace write controls or product-local builders.
- `rg -n "trace-console|persona_chat_tool_calls|assess_persona_reply_status|profile-build" apps packages -g '*.ts' -g '*.tsx'`: expected contract/repository/API/web/worker/test hits proving Trace Console remains wired to persisted profile-build and Persona Chat trace state.

## Current UI Decommission

- The old Trace overview section-card composition is retired in favor of a single data-backed Observatory event timeline with filters and read-only detail drawer.
- The old chat trace detail composition that displayed raw conversation text and raw ProfileBlock-style ids as the main surface is retired in favor of redacted metadata, proof counts, and reply-status/tool-order evidence.
- The old profile-build trace JSON/API-link behavior from Profile Build is retired in favor of the user-facing `/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` route.
- Existing data logic was reused and extended: Trace Console overview/detail client, Next API proxy routes, Product API trace routes, contracts, Profile Build explainability response, and Persona Chat trace repository data.
- No parallel old/new route, feature flag, query mode, hidden legacy state, or alternate rendered UI was introduced.
- No old visual component remains rendered as an alternate Trace UI.
- No temporary coexistence is required for Phase 6.

## Remaining Risks

- The Postman collection was JSON-validated and covered by direct API/browser smoke, but not run through Newman because `newman` is not installed in this checkout.
- The mobile browser still reports the pre-existing `/favicon.ico` 404 from the shared app shell; it is not introduced by the Trace migration and did not block Trace rendering.
