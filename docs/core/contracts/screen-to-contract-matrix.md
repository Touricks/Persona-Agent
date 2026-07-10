# PersonaMemory v10 UI Screen-To-Contract Matrix

Status: partially outdated (audited 2026-07-06) — two known gaps: (1) Profile Preview decision domain switched to record-list rendering after chat E2 (ProfilePreviewPage), row not yet updated; (2) chat tool surface v2 (ADR-017) screens not covered. Chat E7 requires refreshing this matrix. Moved from docs/persona_memory_v10/ui/ on 2026-07-06.

Purpose: enforce the UI Migration Risk Policy (`CLAUDE.md`) that every UI state binds
to a backend API/DTO/selector rather than free UI-owned state. This file tracks the
Profile Build page and the Trace Console profile-build detail, which share one
explainability read model.

Sources:
- Contracts: `packages/contracts/src/profile-build.ts`, `packages/contracts/src/trace-console.ts`
- Web explainability adapter: `apps/web/src/profile/profile-build-explainability.ts`
- Web screens: `apps/web/src/profile/ProfileBuildPage.tsx`, `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx`
- Related migration matrix (Phase 1-6 baseline): `docs/audit/screen-to-contract-matrix.md`

## Read-model chain (shared by both surfaces)

Fastify `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`
returns `TraceConsoleProfileBuildDetailResponse`. The Next proxy route
`apps/web/app/api/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]/route.ts`
wraps it with `buildProfileBuildExplainabilityResponse`, producing
`TraceConsoleProfileBuildExplainabilityResponse` which adds:
- `stepViews`: 7 top-level entries (one per top-level pipeline step); the
  `extract_profile_patch` entry nests the five `extract_profile_patch:{section}`
  per-domain steps under `children` (12 nodes total; hierarchical since 088,
  flat 12-entry list before). Steps with no persisted row render as `not_started`.
- `domainProgress`: five-domain candidate/verified/rejected counts.

## Matrix

| Surface / UI element | Route | Bound contract (read model -> field / selector) | Behavior & status vocabulary | Rendered? | Phase / note |
|---|---|---|---|---|---|
| Profile Build - step timeline | `/workspaces/[workspaceId]/profile/build` | `TraceConsoleProfileBuildExplainabilityResponse.stepViews` (7 top-level rows; five `extract_profile_patch:{section}` steps nest as `children` of `extract_profile_patch`); rendered via `<ProfileBuildSteps steps={runDetail.stepViews} />` | Per-step status from `profileBuildStepViewStatusSchema`: `not_started`/`queued`/`running`/`succeeded`/`rejected`/`failed`/`skipped`. Parent row shows `n/5` section progress (`summarizeSectionStepProgress`); children render indented under a view-only fold (default expanded). Absent persisted rows show `not_started`; timestamps render via `formatLocalDateTime` (browser TZ + app locale) | Yes | B4; 088 nested timeline |
| Profile Build - five-domain progress | `/workspaces/[workspaceId]/profile/build` | `TraceConsoleProfileBuildExplainabilityResponse.domainProgress`; rendered via `<ProfileBuildDomainProgressCards domainProgress={runDetail.domainProgress} />` | `not_started`/`recorded` per section with candidate/verified/rejected counts from durable candidate summaries | Yes | B4 |
| Profile Build - run status chip / copy | `/workspaces/[workspaceId]/profile/build` | `TraceConsoleProfileBuildExplainabilityResponse.run.status` (`profileBuildRunStatusSchema`) -> `copyByStatus[status]` | Status vocabulary now includes `completed_partial`, copy title "Build completed with gaps" (body: core identity built, one or more domains failed and left unchanged, "Open Trace for per-domain status"). Existing `completed`/`completed_no_delta`/`failed`/`cancelled` copy unchanged | Yes | B4 |
| Profile Build - polling control / mount restore | `/workspaces/[workspaceId]/profile/build` | `shouldPollProfileBuildRun(run.status)` + `selectLatestProfileBuildRunId(profileBuilds)` (mount path) in `profile-build-explainability.ts` | Whitelist is `queued`/`running` only; polling stops on any terminal status including `completed_partial`. Mount restores the newest run regardless of status (088): terminal runs are fetched once and rendered read-only with no polling; the start button is never locked by a terminal run | N/A (control logic) | B4; 088 mount restore |
| Profile Build - start guard / 409 takeover | `/workspaces/[workspaceId]/profile/build` | `hasInFlightProfileBuildRun(runDetailState)` (pure, in `ProfileBuildPage.tsx`) + `profileBuildRunConflictErrorCode` (`PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT`, `packages/contracts/src/profile-build.ts`); on 409 the existing runId is recovered from the trace overview via `resolveInFlightRunId` -> `selectResumableProfileBuildRunId` (queued/running only, no 409-message parsing; distinct from the 088 mount path, which uses `selectLatestProfileBuildRunId` and accepts any status) | Workspace single-flight: at most one `queued`/`running` run per workspace (partial unique index + in-transaction pre-check server-side). In-flight disables the start button with `build.run.inFlightBlocked` copy; a 409 auto-reattaches to the existing run, renders `build.run.conflictResumed`, and resumes polling | Yes | 2026-07-10 single-flight |
| Trace Console - profile-build detail step timeline | `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` | Same `TraceConsoleProfileBuildExplainabilityResponse.stepViews` via `TraceConsoleProfileBuildDetailView` -> `renderStepTimeline(detail.stepViews)` | Same nested step shape and status vocabulary as Profile Build page (7 top-level + 5 children with parent `n/5` chip; audit view renders children always expanded); read-only, no write controls; timestamps via `formatLocalDateTime` | Yes | B4; 088 nested timeline |
| Trace Console + Profile Build - per-section agent-run fields | `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` and `/workspaces/[workspaceId]/profile/build` | `stepViews[].outputSummary.agentRunSummary` (`{strategy,rounds,stopReason,fallbackReason?,section?,noEvidenceReasonRedactions?}`) + top-level `outputSummary.sectionStatus`, narrowed by pure `selectAgentRunSummary` / `selectSectionStatus` in `profile-build-explainability.ts` (outputSummary stays `z.record` passthrough, no schema change) | Compact runtime chip line on each of the five `extract_profile_patch:{section}` steps: strategy chip (`fixed`/`langchain`), rounds, `stop:{stopReason}`, and — when present — `sectionStatus` (`extracted`/`empty_no_evidence`/`failed_*`, failed reads as error tone) and warning-tone `fallback:{fallbackReason}` / redaction count. Steps without an `agentRunSummary` render no line. Read-only both surfaces | Yes | B6b (2026-07-04) |
| Trace Console - per-section emit toolcalls (grouped) | `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` | `TraceConsoleProfileBuildExplainabilityResponse.workflowToolCalls[]` split by `groupProfileBuildToolCallsBySection(run.id, workflowToolCalls)`: rows whose key matches `profile-build:{runId}:{section}:{seq}:{toolName}` (or whose `outputSummary.section` names a domain) fold into five per-section groups ordered by loop `seq`; non-section skeleton rows stay in the flat `ExpandableListSection` | Read-only; five foldable groups (fold is view-only state, no write control) in canonical domain order; per-section emits appear for completed runs; status from `profileBuildStepStatusSchema` | Yes | B4 (B6b grouping 2026-07-04) |
| App shell - profile-build warning badge | all `/workspaces/[workspaceId]/*` routes (AppShell footer, desktop sidebar + mobile nav) | `getTraceConsoleOverview(workspaceId, {limit:1})` -> `profileBuilds[0].profileBuildRunId`, then `TraceConsoleProfileBuildExplainabilityResponse.issues` + `run.warnings`, resolved once per AppShell mount by `useProfileBuildWarningRunId` (single fetch pair shared by both nav variants, no polling); rendered via `ProfileBuildWarningBadgeView` beside the language switcher | Lights up when the latest profile-build run recorded issues or redaction warnings; read-only deep link to `/workspaces/{id}/trace/profile-build/{runId}` (ADR-007 compliant); silent null on any fetch/parse failure; workspace scope only, never on catalog routes | Yes | 088 (2026-07-10) |
| Preview - five-domain tri-state badge | `/workspaces/[workspaceId]/profile/preview` | `ProfilePreviewResponse.sectionStatuses` (`profileBuildSectionStatusMapSchema`) + `ProfilePreviewResponse.noEvidenceReasons` (`profilePreviewNoEvidenceReasonMapSchema`), derived server-side from the run that produced the previewed commit (`activeCommit.lastProfileBuildRunId` -> `ProfileBuildRepository.getProfileBuildSectionStatusView`); rendered via `<ProfilePreviewDomainStatusBadges />` over `profileSectionSchema.options` with labels from `profileBuildDomainMetadataMap` | Per-domain tri-state chip: `extracted` -> 有内容, `empty_no_evidence` -> 无证据 (native tooltip = persisted worker-redacted `noEvidenceReason`), `failed_provider`/`failed_validation` -> 抽取失败, absent/no-run -> neutral 未构建. SSR-stable (no dates/nondeterministic ids); Preview shows no raw source text | Yes | B6b |

## Contract boundaries / notes

- Both the Profile Build page and the Trace Console profile-build detail bind to one
  explainability read model; the `stepViews` tree (7 top-level entries, five section
  children under `extract_profile_patch`) and status vocabulary must not drift
  between them.
- `completed_partial` is a terminal status. The status chip communicates the gap and
  routes the user to Trace for per-domain detail; the page must not re-poll or imply
  the build is still running.
- `run.resultSummary.sectionStatuses` is a partial map: fail-fast on `role_profile`
  can short-circuit before other domains are attempted, so absent keys are valid and
  any rendering must tolerate missing sections.
- Trace Console profile-build detail stays read-only (no repair/replay/import/write).

## Changelog

- 2026-07-10 (single-flight): Added the Profile Build start guard / 409 takeover row.
  Server enforces one `queued`/`running` run per workspace
  (`profile_build_runs_workspace_single_flight_idx` + in-transaction pre-check, both
  returning 409 `PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT`); the page binds its start-button
  state to `hasInFlightProfileBuildRun` and reattaches to the existing run via
  `resolveInFlightRunId` on 409. Supersedes the old assumption that a workspace may run
  multiple builds concurrently.
- 2026-07-04 (B6b): Rendered the planned Preview per-section badge as the five-domain
  tri-state badge row (`<ProfilePreviewDomainStatusBadges />`). Bound to two additive
  optional `ProfilePreviewResponse` fields — `sectionStatuses`
  (`profileBuildSectionStatusMapSchema`) and `noEvidenceReasons`
  (`profilePreviewNoEvidenceReasonMapSchema`) — derived server-side from the run that
  produced the previewed commit (`activeCommit.lastProfileBuildRunId` ->
  `ProfileBuildRepository.getProfileBuildSectionStatusView`, a read-only read model over
  `result_summary.sectionStatuses` and each `empty_no_evidence` section step's
  worker-redacted `noEvidenceReason`). Tri-state: 有内容 / 无证据 (tooltip = reason) /
  抽取失败 / neutral 未构建 when a commit has no producing run outcomes.
- 2026-07-04 (B6b - Trace agent-run fields): Surfaced the per-section extraction
  agent-run fields the worker persists (B4/B5) into both build surfaces.
  `profile-build-explainability.ts` gained pure accessors `selectAgentRunSummary` /
  `selectSectionStatus` (typed narrowing over the `z.record` `outputSummary.agentRunSummary`
  / `outputSummary.sectionStatus`, no contract change) and
  `groupProfileBuildToolCallsBySection` (splits `workflowToolCalls` into five per-section
  groups by the `profile-build:{runId}:{section}:{seq}:{toolName}` key / fallback
  `outputSummary.section`, ordered by loop `seq`). The Trace Console detail step timeline
  and the Profile Build Mission Control Timeline now render the compact
  strategy/rounds/stopReason chip line with warning-tone fallback + sectionStatus; the Trace
  Console workflow tool-call list now folds into five per-section groups. All additions stay
  read-only (folding is view-only state) and SSR-stable (no locale dates, no random ids).
- 2026-07-04 (B4): Added Profile Build and Trace Console profile-build rows for the
  per-section extraction channel: five `extract_profile_patch:{section}` step views
  (12-item `stepViews` total), `completed_partial` run status with "Build completed
  with gaps" copy, `shouldPollProfileBuildRun` whitelist of `queued`/`running`,
  per-section `emit_profile_section_signals` workflow toolcalls in the detail view, and
  `run.resultSummary.sectionStatuses` recorded as contract-available B6 Preview badge
  data source (not yet rendered).
