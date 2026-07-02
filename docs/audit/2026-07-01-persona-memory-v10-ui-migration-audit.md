# PersonaMemory v10 UI Migration Audit

Date: 2026-07-01

Repository: `/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`

Mode: audit only. No UI implementation or product code changes were made. This report replaces the earlier audit note that was accidentally based on a different checkout.

## 0. Executive Summary

Overall readiness: **yellow**.

The current repository is the correct PersonaMemory v10 app. The P0 durable backend chain is materially present: workspace catalog, source import, speaker binding, role registry, Profile Build, PersonaDocument versioning, PersonaHead, Profile Preview, Persona Chat, explicit chat transcript import, and read-only Trace Console all have real contracts, API routes, repositories, and UI routes. The next UI migration should therefore preserve backend truth and reshape the current MUI screens toward `docs/reference/UI_design/`, not rebuild local prototype state in React.

The largest gap is not missing product data. It is that the current UI is an operational light MUI shell while the target draft is a darker Observatory-style experience with stronger navigation, status storytelling, timelines, version review, and explainability. Several target screens are already backed by useful read models, but some target interactions still need data-backed API/read model work before UI parity.

Top 5 P0 blockers for the UI migration:

1. **Target UI cannot be copied as product state.** `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html:2092-3337` contains prototype-local state and demo mutations. The migration must translate its interaction intent into Next/MUI backed by Product API.
2. **Workspace Home still uses static shell module status.** `apps/web/src/shell/read-model.ts:67-115` hardcodes route readiness, while the target Workspace Home expects source/persona/activity/module status from data.
3. **Workspace Home visual/content model is thin.** `apps/web/src/workspaces/WorkspaceControlPage.tsx:68-109` renders generic cards and static descriptions, while the target draft expects workspace metadata, counts, module status, and activity feed (`PersonaMemory Observatory.dc.html:289-369`).
4. **Version History / Restore is not a primary UI surface.** Backend restore support exists in `packages/db/src/profile-build-repository.ts:799`, and the target draft has a visible version timeline and restore button (`PersonaMemory Observatory.dc.html:1322-1513`), but no Product API/UI route currently exposes restore as a safe user workflow.
5. **Standalone Profile Build trace detail page is missing.** Product API exists at `apps/api/src/routes/trace-console.ts:74-89`, and Profile Build embeds detail, but there is no route file for `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]`.

Top 5 implementation opportunities:

1. `apps/web/app/page.tsx:1-8` already renders Workbench Landing at `/`, so the earlier root-route issue is fixed.
2. Next proxy and Fastify routes already cover the main P0 data path, including workspace, import, roles, profile build, preview, chat, transcript import, and trace.
3. Role Registry production UI already uses the exact five speaker decisions and data-backed pending/processed source separation (`apps/web/src/roles/RoleRegistryPage.tsx:77-101`).
4. Profile Build already polls persisted trace detail and renders seven-step/five-domain progress from backend read models (`apps/web/src/profile/ProfileBuildPage.tsx:94-147`).
5. Persona Chat contracts enforce ProfileBlock string read tools and separate reply status assessment before final text generation (`packages/contracts/src/chat.ts:51-94`).

Recommended first implementation phase:

**Phase 1 should migrate AppShell, Workbench Landing, and Workspace Home visual/information architecture first**, while adding only the minimum read-model fields needed for module status and activity. Do not start by repainting deep screens in isolation; the target draft's core experience is a coherent Observatory shell.

## 1. Inputs Inspected

### Commands Run

Preflight:

```text
pwd
git status --short --branch
find . -maxdepth 3 \( -name package.json -o -name pnpm-lock.yaml -o -name pnpm-workspace.yaml -o -name .nvmrc -o -name .node-version -o -name docker-compose.yml -o -name compose.yml \) -print
node -v
pnpm -v
```

Preflight output:

```text
/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent
## 0630_v10_s2...origin/0630_v10_s2 [ahead 5]
 M .gitignore
 M AGENTS.md
 M apps/web/next-env.d.ts
 M docs/logs/logs.md
 D docs/reference/comment_example.py
?? docs/audit/
?? docs/reference/UI_design/
v25.9.0
11.7.0
```

Package/runtime files found:

```text
./pnpm-lock.yaml
./package.json
./packages/deepagent-runtime/package.json
./packages/contracts/package.json
./packages/provider-surface/package.json
./packages/object-store/package.json
./packages/persona-core/package.json
./packages/local-dev/package.json
./packages/db/package.json
./docker-compose.yml
./apps/web/package.json
./apps/api/package.json
./apps/worker/package.json
./pnpm-workspace.yaml
```

Additional inspection commands included:

```text
find apps/web/app -maxdepth 8 -type f | sort
find docs/reference/UI_design -maxdepth 5 -type f | sort
find docs/core -maxdepth 5 -type f | head -200
rg -n "Your workspaces|New workspace|Role Registry|Profile Build|Profile Preview|Trace Console|Restore" docs/reference/UI_design/project/*.html
rg -n "registerZodRoute|url: \"/api/|operationId:" apps/api/src/routes apps/api/src/app.ts
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy|localStorage|sessionStorage|/test|manual DTO|manualDto|fixture builder|replyStatus|assess_persona_reply_status|Agentopia|MBTI|Big Five|numeric trait|reward|autonomous|Create other|Unknown|Ignore|Bind" apps packages docs/core docs/persona_memory_v10 -i
```

### UI Final Draft Contents Summary

Target UI source exists under:

```text
docs/reference/UI_design/README.md
docs/reference/UI_design/project/.thumbnail
docs/reference/UI_design/project/PersonaMemory Landing.dc.html
docs/reference/UI_design/project/PersonaMemory Observatory.dc.html
docs/reference/UI_design/project/support.js
```

The handoff states that `PersonaMemory Observatory.dc.html` is the primary target experience. Important target evidence:

- Workbench catalog: "Your workspaces", "+ New workspace", "Delete selected" (`PersonaMemory Observatory.dc.html:55-153`).
- Workspace shell: Back to Workbench, workspace identity card, nav items Workspace, Import, Roles / Binding, Profile Build, Profile Preview, Chat, Trace (`PersonaMemory Observatory.dc.html:223-281`).
- Workspace Home: workspace metadata, source/persona counts, module cards, activity feed (`PersonaMemory Observatory.dc.html:289-369`).
- Import: "Import Conversation", Feishu/canonical source UX, result actions (`PersonaMemory Observatory.dc.html:382-513`).
- Roles / Binding: Role Registry, source speaker binding, pending/processed sources, five decisions, target/context/other explanation (`PersonaMemory Observatory.dc.html:513-616`).
- Profile Build: empty state, build run, step timeline, five-domain progress, candidate/merge/version/retention explainability (`PersonaMemory Observatory.dc.html:701-1002`, `1159-1192`).
- Profile Preview: target selector, active/historical version view, version timeline, restore button, five-domain cards (`PersonaMemory Observatory.dc.html:1282-1513`).
- Trace Console: overview, categories, drawer detail states for build/candidate verification/merge/chat/system worker (`PersonaMemory Observatory.dc.html:1022-1192`, `3154-3337`).

Visual direction:

- Dark Observatory background, atmospheric/glass panels, gradient action buttons, rounded status chips, compact card grids, timeline/detail drawers.
- Prototype typography references Space Grotesk and Manrope.
- The implementation should translate the target into MUI/React components; do not copy prototype DOM, inline styles, or local state logic.

### Core Docs Summary

`docs/core/` is a synthesized current-state package. It describes PersonaMemory as a Profile Build + Persona Chat stability product and lists the implemented backend/runtime flow. The most relevant current-state docs inspected were:

- `docs/core/README.md`
- `docs/core/architecture/frontend_v1.md`
- `docs/core/architecture/runtime_flow_v1.md`
- `docs/core/contracts/contract_mapping_v1.md`
- `docs/core/contracts/openapi.yaml`
- `docs/core/implementation/slices/ui_migration_readiness_v1.md`

Observed doc/live mismatches:

- Runtime shell `pnpm -v` is `11.7.0`, but root `package.json` declares `packageManager: pnpm@9.15.4` and engine `pnpm >=9.15.4 <10`.
- `docs/core/contracts/contract_mapping_v1.md` names the workspace/source/role DTO family as `workspace.ts`/`roles.ts`; the live source/role contracts are concentrated in `packages/contracts/src/source-role.ts`.
- Queue contracts include dedicated `profile-extraction`, `profile-merge`, and `persona-version` queues, but local worker startup consolidates Profile Build orchestration into the `profile-build` queue (`apps/worker/src/dev-worker.ts:53-90`).

## 2. Source-of-Truth Ledger

| Category | Product Truth | Evidence | Migration Rule |
|---|---|---|---|
| Durable product state | Postgres tables for workspaces, roles, sources, canonical messages, build runs/steps, provider traces, evidence, observations, persona commits/documents/heads/blocks, chat, trace, outbox, worker runs | `packages/db/src/schema.ts:8-558` | UI must read Product API/read models, not prototype state. |
| Source import truth | `source_documents`, `source_speakers`, `canonical_conversation_messages`, `import_quality_reports` | `packages/db/src/schema.ts:40-134` | Import UI may accept source text but long-term raw retention must follow policy. |
| Role/binding truth | `workspace_roles`, `speaker_role_bindings` | `packages/db/src/schema.ts:20-38`, `79-98` | Role Registry shows target/context only; other is a decision, not a registry role. |
| Profile Build truth | `profile_build_runs`, `profile_build_steps`, `provider_traces`, `workflow_tool_calls`, `trace_issues` | `packages/db/src/schema.ts:136-199`, `428-460` | Seven-step UI should be trace/read-model backed. |
| Candidate/verification truth | `evidence_refs`, `observation_records`, `person_evidence_index` | `packages/db/src/schema.ts:201-256` | Provider output is candidate input only; verified observations drive merge. |
| PersonaDocument/version truth | `persona_version_commits`, `persona_documents`, `persona_heads`, `persona_head_move_audits`, `persona_profile_blocks` | `packages/db/src/schema.ts:258-343` | Preview and chat use saved versions and blocks, not raw provider output. |
| Persona Agent/chat truth | `persona_agents`, `persona_chat_sessions`, `persona_chat_messages`, `persona_chat_tool_calls`, `persona_chat_traces` | `packages/db/src/schema.ts:345-425` | Chat UI must not invent memory or reply status. |
| Runtime-only | Redis/BullMQ queues and transient job execution | `apps/worker/src/dev-worker.ts:53-90` | Queue state can explain runtime, but Postgres remains durable truth. |
| Developer-only | `packages/local-dev` runtime/dev-state and test-user helpers | `package.json` scripts, `packages/local-dev` | Do not expose as P0 product truth. |
| Target design reference | `docs/reference/UI_design/project/*.html` | Design files above | Treat as experience source, not backend/source-of-truth source. |

Conflict summary:

- UI draft includes demo-local mutations such as source delete and restore toast in prototype JS (`PersonaMemory Observatory.dc.html:2612`, `2420-2421`). These must become Product API flows before production UI.
- `apps/web/src/shell/read-model.ts:67-149` is static and should not be mistaken for product module readiness.
- `packages/db/src/schema.ts:507-526` contains proactive message tables. They are not P0 UI migration targets and should not leak into the P0 experience.

## 3. Current Route Inventory

| Route | Purpose | Component Files | Data Source | Target UI Mapping | Risk | Notes |
|---|---|---|---|---|---|---|
| `/` | Workbench Landing / workspace catalog | `apps/web/app/page.tsx`, `apps/web/src/workspaces/WorkbenchLandingPage.tsx` | Next proxy `/api/workspaces`, `/api/workspaces/bulk-delete`; Product API workspace routes | Workbench catalog | Medium | Data-backed, but visual model differs from target Observatory. Root is correctly not Workspace Control. |
| `/import` | Compatibility blocker without workspace | `apps/web/app/import/page.tsx` | None beyond shell | Deprecated route | Low | Requires workspace selection. |
| `/roles` | Compatibility blocker without workspace | `apps/web/app/roles/page.tsx` | None beyond shell | Deprecated route | Low | Requires workspace selection. |
| `/profile` | Compatibility blocker without workspace | `apps/web/app/profile/page.tsx` | None beyond shell | Deprecated route | Low | Requires workspace selection. |
| `/chat` | Compatibility blocker without workspace | `apps/web/app/chat/page.tsx` | None beyond shell | Deprecated route | Low | Requires workspace selection. |
| `/trace` | Compatibility blocker without workspace | `apps/web/app/trace/page.tsx` | None beyond shell | Deprecated route | Low | Requires workspace selection. |
| `/workspaces/[workspaceId]` | Workspace Control/Home | `apps/web/app/workspaces/[workspaceId]/page.tsx`, `WorkspaceControlPage.tsx` | `/api/workspaces/:workspaceId` plus static shell read model | Workspace Home | High | Needs target metadata/status/activity model; module status currently static. |
| `/workspaces/[workspaceId]/import` | Source import | `apps/web/app/workspaces/[workspaceId]/import/page.tsx`, `ImportConversationPage.tsx` | POST `/api/workspaces/:workspaceId/sources` | Import Conversation | Medium | Data-backed. Keep raw text input only for source import. |
| `/workspaces/[workspaceId]/roles` | Role Registry and per-source speaker binding | `apps/web/app/workspaces/[workspaceId]/roles/page.tsx`, `RoleRegistryPage.tsx` | `/roles`, `/sources`, `/speakers`, `/speaker-bindings`, source DELETE | Role Registry / Speaker Binding | Medium | P0 behavior is close; target visual grouping and progressive affordances still differ. |
| `/workspaces/[workspaceId]/profile` | Profile module split landing | `apps/web/app/workspaces/[workspaceId]/profile/page.tsx`, `ProfileRouteIndexPage.tsx` | Links only | Profile Build / Preview split | Low | Simple bridge route. |
| `/workspaces/[workspaceId]/profile/build` | Profile Build workflow/explainability | `apps/web/app/workspaces/[workspaceId]/profile/build/page.tsx`, `ProfileBuildPage.tsx` | sources/roles, POST profile-builds, GET trace profile-build detail | Profile Build | Medium | Data-backed but still technical and ID-heavy; target wants clearer user-facing build story. |
| `/workspaces/[workspaceId]/profile/preview` | Active PersonaDocument preview | `apps/web/app/workspaces/[workspaceId]/profile/preview/page.tsx`, `ProfilePreviewPage.tsx` | GET `/api/workspaces/:workspaceId/profile-preview` | Profile Preview / Review | Medium | Five-domain preview exists; version history/restore UI not implemented. |
| `/workspaces/[workspaceId]/chat` | Persona target selection and session creation | `apps/web/app/workspaces/[workspaceId]/chat/page.tsx`, `PersonaChatPage.tsx` | GET profile-preview, POST persona-chat session | Persona Agent Card / Persona Chat entry | Medium | Cards approximate Persona Agent entry but no dedicated Persona Agent card surface. |
| `/workspaces/[workspaceId]/chat/[sessionId]` | Persona Chat session | `apps/web/app/workspaces/[workspaceId]/chat/[sessionId]/page.tsx`, `PersonaChatSessionPage.tsx` | GET session/messages/status, POST message, POST transcript import | Persona Chat / explicit transcript import | Medium | Data-backed. Chat composer is the intended free text surface. |
| `/workspaces/[workspaceId]/trace` | Trace Console overview | `apps/web/app/workspaces/[workspaceId]/trace/page.tsx`, `TraceConsoleWorkspaceView.tsx` | GET `/api/workspaces/:workspaceId/trace` | Trace Console overview | Medium | Read-only and data-backed; target drawer/timeline design richer. |
| `/workspaces/[workspaceId]/trace/chat/[sessionId]` | Chat trace detail | `TraceConsoleChatDetailView.tsx` | GET `/trace/chat/:sessionId` | Trace Console chat detail | Low | Read-only proof surface exists. |
| `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]` | Chat message trace detail | `TraceConsoleChatDetailView.tsx` | GET `/trace/chat/:sessionId/:userMessageId` | Trace Console chat detail | Low | Read-only proof surface exists. |
| Missing: `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` | Standalone Profile Build trace detail | No page file found | API exists | Trace Console profile-build detail | High | Profile Build page embeds detail, but target Trace Console needs a direct detail route. |

Loading/empty/error state notes:

- Workbench has loading, typed API error, empty catalog, create, rename, single delete, and bulk delete states.
- Roles has loading, API error, empty pending/processed lists, source delete confirmation, and role edit dialog.
- Profile Build has loading/error/scope states and polls persisted run detail every 2 seconds while active.
- Profile Preview has no-target, no-document, commit-not-found, loading, error, and ready states.
- Chat has no active profile state, session start, message send, response status, and transcript import states.

## 4. Target UI Inventory

| Target Screen | Target Behavior | Visual System Notes | Current Route Mapping | Missing Route/Component | Priority |
|---|---|---|---|---|---|
| Landing / Observatory entry | Brand introduction and route to workbench | Full-screen dark product entry; not a data table | Partial: root already workbench, no marketing landing | Optional separate landing if product wants it | P1 |
| Workbench catalog | List/create/rename/delete/bulk delete workspaces | Dark catalog, animated cards, status chips, explicit empty/error states | `/` | Visual redesign; no new backend semantics | P0 |
| Workspace Home | Module status, counts, recent activity, next actions | Dashboard card grid, compact activity feed, module status chips | `/workspaces/[workspaceId]` | Data-backed activity/module status read model | P0 |
| Import | Upload/paste source, import result, go to roles/trace | Dark form, action row, result panel, route actions | `/workspaces/[workspaceId]/import` | Visual migration only unless result detail expands | P0 |
| Role Registry / Binding | Registry plus source speaker decisions and history | Accordions/panels, pending/processed lists, five decision chips | `/workspaces/[workspaceId]/roles` | Visual migration; possibly more source history detail | P0 |
| Role Classification | Target/context/other semantics | Embedded explanatory copy and decision controls | Same as Roles | No separate route needed unless product decides split | P0 |
| Profile Build | Build scope, run explainability, five-domain progress, candidate/rejection/merge/version/retention summaries | Timeline plus explainability cards | `/workspaces/[workspaceId]/profile/build` | Better user-facing labels and result drilldowns | P0 |
| Profile Preview / Review | Active five-domain PersonaDocument dashboard | Domain cards, target selector, active/historical context | `/workspaces/[workspaceId]/profile/preview` | Historical version selector and restore workflow | P0/P1 |
| Version History / Restore | Inspect commits and restore active head | Timeline, active/historical states, restore CTA | Not implemented as route | Product API and UI for safe restore | P0 for restore UX if included in migration |
| Persona Agent Card | Select agent with active profile and start chat | Agent card with profile status and active version | Partial: `/chat` target role cards | Dedicated card/read model if target requires | P1 |
| Persona Chat | Session list/panel, message composer, memory context, status proof | Split layout with memory/status panels | `/workspaces/[workspaceId]/chat`, `/chat/[sessionId]` | Target layout and better live response affordances | P0 |
| Explicit Chat Transcript Import | Import chat transcript into profile pipeline by explicit action | Dialog/panel with policy and result state | Modal in chat session page | Better progress/history surfacing | P0 |
| Trace Console overview | Read-only timeline of import/binding/build/chat/system worker | Event timeline, filters, drawer detail | `/workspaces/[workspaceId]/trace` | Visual migration and profile-build detail route link | P0 |
| Trace profile-build detail | Show run steps, candidates, merge/version/retention | Drawer/detail screen | API only; embedded in Profile Build | Standalone route/page | P0 |
| Trace chat detail | Tool order, ProfileBlocks, reply status proof | Drawer/detail screen | `/trace/chat/...` | Visual migration only | P0 |

Reusable component targets implied by the draft:

- Observatory shell with desktop sidebar and mobile bottom/nav controls.
- Workspace card, module card, status chip, issue/warning chip.
- Source list item with binding/progress chips.
- Decision segmented controls for the five binding decisions.
- Build step timeline and domain progress card.
- Candidate/evidence/rejection detail card.
- Version timeline item and restore confirmation dialog.
- Persona Agent card and chat memory context panel.
- Trace event item plus read-only drawer/detail layout.

Responsive risks:

- The target draft uses dense multi-column cards. Current MUI pages already use responsive Grid/Stack, but the new dark shell must preserve mobile wrapping for action rows, source lists, decision controls, and chat panes.
- Long backend ids currently appear in several UI surfaces. Target UI should replace most raw ids with copyable secondary metadata or trace-only detail.

## 5. Screen-to-Contract Matrix

| Surface | Current Route | API / Read Model | Product Truth Owner | Current Gap | Severity | Recommended Phase |
|---|---|---|---|---|---|---|
| Workbench landing / workspace catalog | `/` | GET/POST/PATCH/DELETE `/api/workspaces`, POST `/bulk-delete` | `workspaces` plus repository counts | Visual target, richer card status, avoid raw ids as primary copy | P0 | Phase 1 |
| Workspace home | `/workspaces/[workspaceId]` | GET `/api/workspaces/:workspaceId`; static shell read model | `workspaces`, counts across source/roles/build/chat/trace | Needs backend-backed module status and activity feed | P0 blocker | Phase 1 |
| Import | `/workspaces/[workspaceId]/import` | POST `/api/workspaces/:workspaceId/sources` | `source_documents`, `source_speakers`, `canonical_conversation_messages`, `import_quality_reports`, object store | Mostly visual/copy; keep raw text out of non-import surfaces | P0 | Phase 2 |
| Role Registry / Speaker Binding | `/workspaces/[workspaceId]/roles` | GET/POST/PATCH roles; GET sources/speakers; POST bindings; DELETE pending source | `workspace_roles`, `speaker_role_bindings`, `source_documents` | Visual grouping and processed history polish | P0 | Phase 2 |
| Role Classification | Same as Roles | `speakerBindingDecisionSchema` five decisions | `speaker_role_bindings.action`, `workspace_roles.profile_class` | No separate target route; current UI folds into binding | P0 | Phase 2 |
| Profile Build | `/workspaces/[workspaceId]/profile/build` | POST profile-builds; GET trace profile-build detail | `profile_build_runs`, steps, provider traces, observations, commits, retention | Explainability needs more user-facing copy and less raw operational detail | P0 | Phase 3 |
| Profile Preview / Review | `/workspaces/[workspaceId]/profile/preview` | GET profile-preview | `persona_heads`, `persona_version_commits`, `persona_documents`, `persona_profile_blocks` | Target version review/restore incomplete | P0 | Phase 4 |
| Version History / Restore | Missing dedicated route | Repository restore exists; no visible API route found | `persona_heads`, `persona_head_move_audits`, `persona_version_commits` | Need safe Product API and UI confirmation; Trace remains read-only | P0/P1 | Phase 4 |
| Persona Agent Card | Partial in chat landing | GET profile-preview, POST chat session | `persona_agents`, `persona_heads`, `persona_version_commits` | Dedicated agent read model/card missing | P1 | Phase 5 |
| Persona Chat | `/workspaces/[workspaceId]/chat`, `/chat/[sessionId]` | Persona chat session/message/status APIs | `persona_chat_*`, `persona_profile_blocks`, `persona_agents` | Target chat layout/memory context polish; verify polling/browser behavior | P0 | Phase 5 |
| Explicit Chat Transcript Import | Chat session modal | POST `/api/workspaces/:workspaceId/chat-transcript-imports` | transcript source rows, bindings, queued Profile Build | Better progress/history surfacing | P0 | Phase 5 |
| Trace Console overview | `/workspaces/[workspaceId]/trace` | GET `/api/workspaces/:workspaceId/trace` | trace read repository over build/chat/source/queue tables | Target timeline/drawer richer than current overview | P0 | Phase 6 |
| Trace Console profile-build detail | Missing standalone route | GET `/trace/profile-build/:profileBuildRunId` | `profile_build_*`, `provider_traces`, `workflow_tool_calls`, `observation_records`, commits/head moves/retention | Add direct page/link from trace events | P0 | Phase 6 |
| Trace Console chat detail | `/trace/chat/[sessionId]`, `/trace/chat/[sessionId]/[userMessageId]` | GET chat trace routes | `persona_chat_messages`, `tool_calls`, `traces` | Visual migration only; route exists | P0 | Phase 6 |

## 6. Gap Register

| ID | Severity | Area | Evidence | Impact | Recommendation | Phase |
|---|---|---|---|---|---|---|
| GAP-001 | P0 blocker | Workspace Home readiness | `apps/web/src/shell/read-model.ts:67-115`, `WorkspaceControlPage.tsx:80-109` | User sees static module statuses that may not match source/profile/chat state | Add backend-backed workspace module status/activity read model, then migrate cards | Phase 1 |
| GAP-002 | P0 | Workspace Home target parity | `PersonaMemory Observatory.dc.html:289-369`, `WorkspaceControlPage.tsx:68-109` | Current page lacks target dashboard feel and next-action guidance | Replace generic module grid with data-backed Observatory home | Phase 1 |
| GAP-003 | P0 | Workbench visual system | `apps/web/src/shell/theme.ts:5-87`, `PersonaMemory Observatory.dc.html:55-153` | Current light operational shell differs sharply from target dark Observatory | Introduce target shell tokens/components in MUI, preserving accessibility | Phase 1 |
| GAP-004 | P0 | Profile Build trace route | `apps/api/src/routes/trace-console.ts:74-89`, missing page under `apps/web/app/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]/page.tsx` | Trace Console cannot deep link to a profile-build detail screen | Add read-only route using existing trace API | Phase 6 |
| GAP-005 | P0/P1 | Version restore UX/API | `packages/db/src/profile-build-repository.ts:799`, `PersonaMemory Observatory.dc.html:1322-1513` | Target shows restore, but production UI/API flow is absent | Add explicit Product API with confirmation, audit, and browser validation; keep Trace read-only | Phase 4 |
| GAP-006 | P1 | Persona Agent card | `packages/db/src/schema.ts:345-358`, `apps/web/src/chat/PersonaChatPage.tsx` | Chat cards approximate agent entry but do not expose a first-class Persona Agent card | Add a read model if target cards need agent settings/status beyond active profile | Phase 5 |
| GAP-007 | P1 safety | Chat role listing could include legacy other rows | `packages/db/src/persona-chat-read-repository.ts:28-33`, `119-132` | If legacy `other` workspace_roles exist, role-resolution tool block may include them | Filter role list to target/context or prove repository never stores `other` roles | Phase 5 hardening |
| GAP-008 | P1 | Queue contract vs worker runtime shape | `apps/worker/src/dev-worker.ts:53-90` | Docs/contracts imply dedicated queues, runtime consolidates Profile Build into one queue | Document the consolidation in core docs or start dedicated workers consistently | Phase 3/ops |
| GAP-009 | P1 | Raw ids in user-facing UI | `WorkspaceControlPage.tsx:161-168`, Profile Build/Preview cards | Target experience should be understandable without raw ids as primary labels | Move ids into secondary copy/copy buttons or trace detail | All UI phases |
| GAP-010 | Do-not-build | Proactive/autonomous features | `packages/db/src/schema.ts:507-526` | P0 explicitly excludes proactive messages/autonomous behavior | Keep these tables out of P0 nav/UI | Boundary |
| GAP-011 | Acceptable compatibility | Legacy unknown/ignore binding values | `packages/db/src/role-repository.ts:73`, `758-780` | Drift scan finds forbidden old vocabulary in production repository | Accept only as migration compatibility because it normalizes to `other`; do not expose in UI | Boundary |
| GAP-012 | Acceptable current behavior | Import raw text input | `packages/contracts/src/source-role.ts:126-132` | Free text exists outside chat, but it is source import product input | Keep only in Import and explicit transcript import flows; never use browser-local DTO truth | Phase 2 |
| GAP-013 | P1 | `suppressHydrationWarning` broad use | `apps/web/app/layout.tsx:21` | Hides extension/html attribute mismatches but may also mask true layout drift | Keep only if documented for browser extension/html mutation; continue browser hydration checks | Phase 1 hardening |
| GAP-014 | P1 | Package manager mismatch in shell | root `package.json`, preflight `pnpm -v -> 11.7.0` | Local commands may fail engine checks or produce lockfile drift | Use `npx -y pnpm@9.15.4 ...` for validation until shell pnpm is aligned | Ops |

## 7. Boundary And Safety Audit

### Confirmed Good Boundaries

- Root route `/` renders Workbench Landing, not Workspace Control (`apps/web/app/page.tsx:1-8`).
- MUI provider order is correct: `AppRouterCacheProvider` wraps `ThemeProvider` and `CssBaseline` (`apps/web/app/providers.tsx:17-25`).
- Role Registry decisions are exactly five production choices: existing target, new target, existing context, new context, other (`apps/web/src/roles/RoleRegistryPage.tsx:77-101`).
- Pending/processed source split and pending source delete are data-backed (`apps/web/src/roles/RoleRegistryPage.tsx:90-93`, `200-235`; `packages/db/src/role-repository.ts:721-736`).
- Role Registry exposes target/context roles through contract schema only (`packages/contracts/src/source-role.ts:27-35`, `193-210`).
- Profile Build seven steps are contract-defined with user-facing labels/descriptions (`packages/contracts/src/profile-build.ts:12-51`).
- Profile Build extraction/verification/merge/version/retention are persisted in Postgres-backed tables, not browser state (`packages/db/src/schema.ts:136-343`, `428-460`).
- Profile Preview reads active PersonaDocument through a dedicated read model and renders five domains (`apps/web/src/profile/ProfilePreviewPage.tsx:154-205`).
- Persona Chat profile read tools return string ProfileBlocks (`packages/contracts/src/chat.ts:15-53`).
- Final chat output schema does not include replyStatus; status is separated into the reply-status tool contract (`packages/contracts/src/chat.ts:66-94`).
- Trace Console API routes are read-only GET routes (`apps/api/src/routes/trace-console.ts:50-123`).

### Drift Scan Classification

| Pattern | Classification | Notes |
|---|---|---|
| `unknown` / `ignore` in role repository | Acceptable migration compatibility | Legacy stored actions normalize to `other`; current UI does not expose Unknown/Ignore. |
| `mock` / `fake` in tests | Acceptable test boundary | External provider/fetch/time seams appear in tests. No production P0 UI should depend on them. |
| `packages/local-dev` test-user/dev-state | Developer-only | Useful for local runtime; do not expose as product truth. |
| Proactive message schema | Do-not-build for P0 UI | Tables exist but are outside the current P0 migration. |
| `dashboard` or Agentopia-like numeric trait features | Not found in current PersonaMemory P0 UI path | No target migration should add MBTI/Big Five/numeric traits/reward economy. |
| Browser localStorage/sessionStorage product truth | No production match found in inspected P0 paths | Keep it that way for migration. |
| Trace write buttons or fixture builders | No production Trace Console write route found | Trace should remain read-only. |

### Remaining Safety Risks

- `PersonaChatReadRepository.listWorkspaceRoleRows()` does not filter `workspace_roles.profile_class` (`packages/db/src/persona-chat-read-repository.ts:119-132`). If any legacy `other` roles exist, they may appear in the role-resolution ProfileBlock. This is a hardening item before richer Chat UI.
- Target prototype restore and source delete interactions are local state in the draft. Production migration must route them through existing or new Product API, never through client-only mutation.
- Profile Preview must continue to avoid raw source text and provider traces as product profile. The target design should show PersonaDocument summaries, not evidence quotes unless intentionally trace-scoped.

## 8. Recommended Migration Phases

| Phase | Scope | Backend/API Work | Frontend Work | Validation |
|---|---|---|---|---|
| Phase 1 | Shell, Workbench Landing, Workspace Home | Add/read module status and activity if existing counts are insufficient | Observatory MUI tokens, nav, catalog cards, workspace home cards | Browser route smoke, Next proxy/API route checks, typecheck/test/lint |
| Phase 2 | Import and Roles / Binding | Reuse current source/role APIs; no new semantics unless source history needs more detail | Dark target forms, action rows, source lists, five-decision controls | Upload/bind/delete pending source browser smoke |
| Phase 3 | Profile Build explainability | Reuse trace profile-build detail; add route only if needed | User-facing seven-step timeline, five-domain candidate/rejection/merge summaries | Start build, observe trace progress, provider readiness check |
| Phase 4 | Profile Preview, Version History, Restore | Add safe restore API/read model if product includes restore | Five-domain dashboard, version timeline, restore confirmation | Verify restore moves PersonaHead to existing commit and writes audit |
| Phase 5 | Persona Agent Card, Persona Chat, transcript import | Harden chat role filtering; reuse chat/import APIs | Agent cards, chat panel, memory context, explicit import result | Browser chat send/status/trace proof, Postman chat smoke collection |
| Phase 6 | Trace Console | Add standalone profile-build detail page using existing API | Observatory timeline/drawer/detail screens | Read-only trace browser smoke; no write controls |

## 9. Route/API/DB Appendix

### Product API Route Map

| Area | Product API Routes |
|---|---|
| System | `GET /api/system/health`, `GET /api/system/ready` |
| Workspaces | `GET/POST /api/workspaces`, `POST /api/workspaces/bulk-delete`, `GET/PATCH/DELETE /api/workspaces/:workspaceId` |
| Source import | `POST /api/workspaces/:workspaceId/sources` |
| Roles / binding | `GET/POST /api/workspaces/:workspaceId/roles`, `PATCH /api/workspaces/:workspaceId/roles/:roleId`, `GET /sources`, `GET /sources/:sourceDocumentId/speakers`, `POST /sources/:sourceDocumentId/speaker-bindings`, `DELETE /sources/:sourceDocumentId` |
| Profile Build | `POST /api/workspaces/:workspaceId/profile-builds` |
| Profile Preview | `GET /api/workspaces/:workspaceId/profile-preview` |
| Persona Chat | `POST/GET /api/workspaces/:workspaceId/persona-chat/sessions`, `GET /sessions/:sessionId`, `GET/POST /sessions/:sessionId/messages`, `GET /messages/:userMessageId/response-status` |
| Explicit transcript import | `POST /api/workspaces/:workspaceId/chat-transcript-imports` |
| Trace Console | `GET /api/workspaces/:workspaceId/trace`, `GET /trace/profile-build/:profileBuildRunId`, `GET /trace/chat/:sessionId`, `GET /trace/chat/:sessionId/:userMessageId` |

### Worker Runtime Map

Started queues in local dev worker:

- `profile-build`
- `chat-transcript-import`
- `chat-response`

The outbox publisher is enabled and publishes pending `queue_outbox` jobs. Dedicated queue contract names for `profile-extraction`, `profile-merge`, and `persona-version` exist in contracts, but current local worker startup does not start them separately.

### Contract Enum Highlights

- Speaker decisions: `bind_existing_target`, `create_new_target`, `bind_existing_context`, `create_new_context`, `other`.
- Registry role classes: `target`, `context`.
- Profile Build steps: `prepare_build`, `extract_profile_patch`, `verify_candidate_signals`, `merge_profile_patch`, `save_persona_version`, `retention_cleanup`, `write_trace`.
- Profile Build domains: `role_profile`, `dialogue_style`, `decision_action`, `relationship_memory`, `topic_memory`.
- Chat final output: `messageText`, optional `optionalActionHint`; no final-output-owned `replyStatus`.

## 10. Final Verification

This report is a docs-only audit. No product code, tests, generated build artifacts, or UI implementation files were intentionally modified.

Validation commands to run after this write:

```text
git diff --check
git status --short
```
