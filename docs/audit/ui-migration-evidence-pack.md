# PersonaMemory v10 UI Migration Evidence Pack

Date: 2026-07-01

## Source Double-Check Result

Pass.

- `pwd`: `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`
- Branch: `0630_v10_s2`
- `docs/reference/UI_design/` exists and contains PersonaMemory Landing/Observatory design assets.
- `docs/core/` exists and contains PersonaMemory technical/current-state docs.
- `docs/persona_memory_v10/product/` exists and contains PersonaMemory product docs.
- App stack matches PersonaMemory v10 expectations: `apps/web`, `apps/api`, `apps/worker`, `packages/contracts`, `packages/db`, `packages/persona-core`, `packages/deepagent-runtime`, plus local/runtime support packages.

Gate command outputs were checked with:

```bash
pwd
git status --short --branch
find docs/reference/UI_design -maxdepth 4 -type f | sort | sed -n '1,120p'
find docs/core -maxdepth 4 -type f | sort | sed -n '1,160p'
find docs/persona_memory_v10/product -maxdepth 4 -type f | sort | sed -n '1,160p'
find apps packages -maxdepth 3 -name package.json -print | sort
```

The working tree already contained unrelated local changes before this Phase 7 evidence work: `.gitignore`, `AGENTS.md`, `docs/logs/logs.md`, deleted `docs/reference/comment_example.py`, untracked `apps/web/output/`, the UI migration prompt/design/audit source folders.

## Runtime Evidence

- `npx -y pnpm@9.15.4 local:provider:check`: pass. Provider returned HTTP 200, status `completed`, response id present.
- `curl -s -o /tmp/persona-phase7-health.json -w '%{http_code}' 'http://127.0.0.1:8787/api/system/health?verbose=false'`: returned `200`.
- Unquoted health curl was blocked by zsh globbing on `?`; rerun with a quoted URL succeeded.

## Browser Smoke

Browser: Codex in-app browser against `http://127.0.0.1:3000`.

Workspace used: `workspace_821f9c1b-ea59-4b64-97ac-0559b045518e` (`Test`).

Workflow evidence:

- Workbench Landing loaded `/` and displayed `Your workspaces` plus the existing `Test` workspace.
- Workspace Home loaded `/workspaces/:workspaceId` and displayed data-backed `Module readiness` and `Recent activity`.
- Import loaded `/workspaces/:workspaceId/import`.
- Imported one canonical JSONL QA source through the UI:
  - filename: `phase7-qa-1782920211679.jsonl`
  - API persisted source: `source_3309d183-f555-4646-a44f-83276594f188`
  - result: `3 speakers detected`, `3 canonical messages`
- Role Registry loaded from the import result link and displayed target/context/other semantics:
  - `Target = owns Persona Profile / Persona Agent.`
  - `Context = can appear in target RelationshipMemory, but has no full profile.`
  - `Other = discarded after import; creates no role.`
- Bound three speakers through the UI:
  - Speaker A -> new target role
  - Speaker B -> new context role
  - Speaker C -> other
- Product API verification after binding:
  - QA source status: `processed`
  - confirmed bindings: `3/3`
  - lifecycle status after Profile Build retention: `discarded`
  - created roles: `Phase7 Target 1782920277736`, `Phase7 Context 1782920277736`
- Profile Build loaded `/workspaces/:workspaceId/profile/build`.
- Start Profile Build was enabled and clicked through the UI.
- Product API/Trace verification after build:
  - run: `profile_build_run_5224d29f-b61f-44a4-816f-e808023d8b3f`
  - status: `completed`
  - source: `source_3309d183-f555-4646-a44f-83276594f188`
  - target role count: 3
  - step count: 8
  - workflow tool calls: 9
  - provider traces: 1
- Profile Preview loaded `/workspaces/:workspaceId/profile/preview`.
- Browser verified `Active PersonaDocument version`, `Version timeline`, restore confirmation copy, and executed one historical restore. The success banner displayed `is now the active Persona version`.
- Persona Chat loaded `/workspaces/:workspaceId/chat`.
- Browser clicked `Start session`, opened session `chat_session_a7ca7c7c-8f46-4011-94e8-8a9aae347307`, sent one user message, and observed pending state followed by `answered`.
- Chat Trace API verification for the browser-smoked session:
  - message count: 2
  - tool-call count: 6
  - trace count: 1
  - reply status: `answered`
  - status tool call count: 1
  - persona message count: 1
  - status tool call seen before persona message: `true`
- Explicit chat transcript import confirmation opened and displayed policy copy. The dialog was canceled; no transcript import was confirmed in Phase 7.
- Chat Trace loaded `/workspaces/:workspaceId/trace/chat/:sessionId` and displayed `Persona Chat Session Trace` plus `ProfileBlocks and trace facts`.
- Trace overview loaded `/workspaces/:workspaceId/trace` and displayed `Observatory event timeline` plus `read-only`.
- Profile-build Trace detail loaded `/workspaces/:workspaceId/trace/profile-build/profile_build_run_5224d29f-b61f-44a4-816f-e808023d8b3f` and displayed `Profile Build Trace` plus `Provider/tool calls`.
- In-app browser console for the final Preview/Chat/Trace smoke had no warnings or errors.

No screenshots were generated for Phase 7. Evidence is recorded as command output and browser/API observations above.

## Existing Browser Script

There is no full Playwright E2E workflow script in `package.json` or `apps/web/package.json`.

Existing browser script run:

```bash
npx -y pnpm@9.15.4 web:hydration-check
```

Result: pass. No hydration messages, no page errors, body Emotion style count `0`, head Emotion style count `81`.

Recommended repeatable smoke checklist until a full E2E script exists:

1. Load `/` and open an existing workspace.
2. Load Workspace Home and verify module readiness/activity.
3. Import canonical JSONL source, then follow the result to Roles.
4. Bind speakers as target/context/other and verify processed source state.
5. Start Profile Build and open its Trace detail.
6. Open Profile Preview, inspect version timeline, and restore one historical version when present.
7. Start Persona Chat, send one message, wait for response status, and open Chat Trace.
8. Open explicit transcript import confirmation and cancel unless the test explicitly covers import.
9. Open Trace overview and profile-build detail.
10. Check console/page errors and mobile overflow for affected pages.

## Required Checks

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
npx -y pnpm@9.15.4 web:check
npx -y pnpm@9.15.4 web:hydration-check
git diff --check
```

Results:

- `typecheck`: pass.
- `test`: pass, 45 files and 270 tests.
- `lint`: pass.
- `web:check`: pass. Next route list included all P0 workspace routes plus API proxy routes.
- `web:hydration-check`: pass.
- `git diff --check`: pass before writing this evidence pack; repeated before commit.

`newman` is not installed locally (`command -v newman` returned no path), so Postman collections were not run with Newman in Phase 7. Phase 1-6 collections remain JSON-validated in their task summaries.

## Route List

Next production build route output:

```text
/
/_not-found
/api/workspaces
/api/workspaces/[workspaceId]
/api/workspaces/[workspaceId]/chat-transcript-imports
/api/workspaces/[workspaceId]/home-summary
/api/workspaces/[workspaceId]/persona-chat/sessions
/api/workspaces/[workspaceId]/persona-chat/sessions/[sessionId]
/api/workspaces/[workspaceId]/persona-chat/sessions/[sessionId]/messages
/api/workspaces/[workspaceId]/persona-chat/sessions/[sessionId]/messages/[userMessageId]/response-status
/api/workspaces/[workspaceId]/profile-builds
/api/workspaces/[workspaceId]/profile-preview
/api/workspaces/[workspaceId]/profile-preview/restore-head
/api/workspaces/[workspaceId]/roles
/api/workspaces/[workspaceId]/roles/[roleId]
/api/workspaces/[workspaceId]/sources
/api/workspaces/[workspaceId]/sources/[sourceDocumentId]
/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/speaker-bindings
/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/speakers
/api/workspaces/[workspaceId]/trace
/api/workspaces/[workspaceId]/trace/chat/[sessionId]
/api/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]
/api/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]
/api/workspaces/bulk-delete
/chat
/import
/profile
/roles
/trace
/workspaces/[workspaceId]
/workspaces/[workspaceId]/chat
/workspaces/[workspaceId]/chat/[sessionId]
/workspaces/[workspaceId]/import
/workspaces/[workspaceId]/profile
/workspaces/[workspaceId]/profile/build
/workspaces/[workspaceId]/profile/preview
/workspaces/[workspaceId]/roles
/workspaces/[workspaceId]/trace
/workspaces/[workspaceId]/trace/chat/[sessionId]
/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]
/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]
```

Root compatibility routes `/import`, `/roles`, `/profile`, `/chat`, and `/trace` render `WorkspaceRequiredPage` blockers rather than old full-page UI.

## Safety Scan Results

Required scan outputs were captured under `/tmp/persona-phase7-scans/` for bounded inspection.

```bash
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

Result: 151 hits. Classification: expected test-only fetch/provider/time/repository mocks and fakes, plus comments describing external-provider boundary fakes. No P0 implementation path depends on mock/fake/dummy product state.

```bash
rg -n "PersonaSnapshot|EvidenceGap\\[\\]|direct \\| applied \\| bounded \\| no_answer|/test" apps packages docs/core docs/persona_memory_v10 -g '*.ts' -g '*.tsx' -g '*.md' || true
```

Result: 110 hits. Classification: docs-only guardrails, deprecated-name documentation, prompt text, and API tests asserting `/test` is absent. No active route file creates `/test`.

```bash
rg -n "replyStatus|PersonaReplyStatus|assess_persona_reply_status" apps packages -g '*.ts' -g '*.tsx'
```

Result: 206 hits. Classification: expected contracts, provider-surface schema guard, DeepAgent runtime enforcement, DB persistence, Trace Console proof, and tests. Final provider reply schema guard still asserts no final-output-owned `replyStatus`.

```bash
rg -n "localStorage|sessionStorage" apps packages -g '*.ts' -g '*.tsx'
```

Result: 0 hits.

```bash
rg -n "manual DTO|manualDto|fixture builder|repair|replay" apps packages docs/core docs/persona_memory_v10 -i || true
```

Result: 107 hits. Classification: docs/prompt guardrails, queue outbox replay terminology, PersonaDocument domain field `repairAndBoundaryPatterns`, restore audit enum `admin_repair`, and negative Trace UI tests. No active Trace write/repair/replay controls were found.

## No Dual UI Gate

Pass.

- Active P0 routes have one user-facing implementation per route.
- No `apps/web`, `apps/api`, or `packages` source imports `docs/reference/UI_design`, `.dc.html`, `support.js`, or prototype-local design assets.
- No `localStorage` or `sessionStorage` product truth is used.
- Root compatibility routes block workspace-scoped modules until workspace selection; they do not render old full-page module UIs.
- Search for `legacy|classic|old UI|new UI|feature flag|featureFlag|query param|hidden legacy` in `apps/web` found only tests, comments for proxy query preservation, and a compatibility test fixture shape.
- No route tabs, query modes, env flags, feature flags, or alternate old/new route pairs were found for the migrated P0 surfaces.

## Final Gap Register

| Gap | Final status |
|---|---|
| GAP-001 Workspace Home readiness | Done in Phase 1 with Product API-backed home summary/module readiness. |
| GAP-002 Workspace Home target parity | Done in Phase 1 as Observatory-style workspace home. |
| GAP-003 Workbench visual system | Done in Phase 1 across shell/workbench/home. |
| GAP-004 Profile Build trace route | Done in Phase 6 with `/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`. |
| GAP-005 Version restore UX/API | Done in Phase 4; Phase 7 browser smoke executed one historical restore and confirmed audit-safe behavior. |
| GAP-006 Persona Agent card | Deferred P1. Current Chat target cards are truthful active-profile entries; no dedicated Agentopia/personality/reward card was added. |
| GAP-007 Chat role listing hardening | Deferred P1 safety. Existing current data has target/context roles only through the UI, but `PersonaChatReadRepository.listWorkspaceRoleRows()` still does not filter `profile_class`; handle before richer role-resolution UX. |
| GAP-008 Queue contract vs worker runtime shape | Deferred P1/ops documentation. Local worker still runs consolidated `profile-build`, `chat-transcript-import`, and `chat-response` queues. |
| GAP-009 Raw ids in user-facing UI | Mostly addressed for P0 primary UX; remaining ids are secondary trace/audit metadata. Keep as P1 polish. |
| GAP-010 Proactive/autonomous features | Do-not-build for P0. Not added. |
| GAP-011 Legacy unknown/ignore binding compatibility | Accepted compatibility boundary. UI exposes only target/context/other decisions. |
| GAP-012 Import raw text input | Accepted product input. Raw source text remains confined to Import and explicit transcript-import workflows. |
| GAP-013 `suppressHydrationWarning` broad use | P1 hardening. Current `web:hydration-check` passes with no hydration messages/page errors. |
| GAP-014 pnpm shell mismatch | P1 ops. Validation used `npx -y pnpm@9.15.4 ...` consistently. |

## Deferred And Do-Not-Build

Deferred P1:

- Dedicated Persona Agent card/read model if future product scope needs settings/status beyond active profile.
- Chat role-list filtering hardening in `PersonaChatReadRepository.listWorkspaceRoleRows()`.
- Queue runtime/docs alignment for dedicated versus consolidated Profile Build queues.
- Raw-id polish in secondary audit/detail surfaces.
- Hydration suppression hardening beyond the current passing check.
- Local shell pnpm alignment with root `packageManager`.
- Full repeatable Playwright E2E workflow script.
- Newman installation or CI runner for Postman collections.

Do-not-build:

- Agentopia simulation.
- Rewards, MBTI, Big Five, numeric personality traits, or proactive sending.
- Trace Console write, repair, replay, or manual DTO construction.
- `/test` route.
- Ordinary Persona Chat automatic long-term memory writes.
- Final-response-owned `replyStatus`.

## Current UI Decommission

- Old visual implementations from Phases 1-6 remain retired from active routes.
- Compatibility module routes remain workspace-selection blockers only; they do not host old full-page UI.
- Useful data logic remains reused through Product API clients, DTO parsing, read models, and repository-backed routes.
- No unavoidable temporary coexistence was found.
- No out-of-scope features were added during Phase 7.
