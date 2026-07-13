# PersonaMemory UI Screen-To-Contract Matrix

Status: Accepted current-state matrix

Owner: Product API, contracts, and frontend maintainers

Last Updated: 2026-07-13

Purpose: keep user-visible state bound to a current Product API/DTO/selector,
without reviving deleted compatibility readers. Historical migration matrices
remain process evidence only and are not current route authority.

Sources:

- Profile Build contracts: `packages/contracts/src/profile-build.ts`
- Model-call Trace contracts: `packages/contracts/src/trace-console.ts`
- Profile Build client/view: `apps/web/src/profile/{profile-build-client.ts,ProfileBuildPage.tsx}`
- Trace client/views: `apps/web/src/trace/{workspace-model-call-client.ts,WorkspaceModelCallTimelineView.tsx,WorkspaceModelCallDetailView.tsx}`
- Canonical decisions: ADR-022 and `docs/core/techstack/07-trace-console-local-workspaces.md`

## Current read-model chains

Profile Build owns its workflow state:

```text
GET /api/workspaces/:workspaceId/profile-builds?limit=1
GET /api/workspaces/:workspaceId/profile-builds/:profileBuildRunId/status
  -> ProfileBuildRunListResponse / ProfileBuildRunStatusResponse
  -> ProfileBuildPage
```

Trace owns only model interactions:

```text
GET /api/workspaces/:workspaceId/trace/model-calls
GET /api/workspaces/:workspaceId/trace/model-calls/:modelCallId
  -> WorkspaceModelCallListResponse / WorkspaceModelCallDetailResponse
  -> WorkspaceModelCallTimelineView / WorkspaceModelCallDetailView
```

The two chains are deliberately separate. Profile Build status contains no
provider input/output; Trace contains no workflow/queue/import status and does
not join business tables to reconstruct a call.

## Matrix

| Surface / UI element | Route | Bound contract / selector | Behavior and status vocabulary |
| --- | --- | --- | --- |
| Profile Build newest-run restore | `/workspaces/[workspaceId]/profile/build` | `ProfileBuildRunListResponse.runs` via `loadProfileBuildRuns`; newest row selected by `selectLatestProfileBuildRunId` | Mount restores the newest run. Only `queued`/`running` continue polling. |
| Profile Build run status and timeline | `/workspaces/[workspaceId]/profile/build` | `ProfileBuildRunStatusResponse.run`, `.stepViews`, `.domainProgress` via `loadProfileBuildRunDetail` | Run status includes `completed_partial` and `cancelled`; both are terminal. Step views retain one-level section children and domain progress is five-domain business state. |
| Profile Build single-flight recovery | `/workspaces/[workspaceId]/profile/build` | `PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` plus a fresh `GET /profile-builds?limit=1` | The client never parses the human error message and never queries Trace to locate the in-flight business run. |
| Trace model-call timeline | `/workspaces/[workspaceId]/trace` | `WorkspaceModelCallListResponse.modelCalls`, `.nextCursor`, `.availability` via `listWorkspaceModelCalls` | Ordered by `startedAt DESC, modelCallId DESC`; filters are status/model/surface/time only. Rows show model/prompt identity, status, duration, usage and capture state—not workflow state or model bodies. |
| Trace model-call detail metadata | `/workspaces/[workspaceId]/trace/model-calls/[modelCallId]` | `WorkspaceModelCallDetailResponse.modelCall` | Shows provider/model/surface, prompt template/version/hash/arm, timing, status, usage and effective parameters. |
| Trace effective input/output | `/workspaces/[workspaceId]/trace/model-calls/[modelCallId]` | `WorkspaceModelCallDetailResponse.record` when availability permits | Server-redacted instructions, structured input, tool declarations, model response/tool calls, provider result and usage. A failed attempt does not fabricate output; a tool-call-only response is valid output. |
| Trace availability and retention | Both canonical Trace routes | `WorkspaceModelCallAvailability` and workspace-scoped retention aggregate | Pending/stale/failed/capacity/retention states are explicit. The UI does not dereference object keys or fall back to recovery/legacy data. |
| Preview five-domain badge | `/workspaces/[workspaceId]/profile/preview` | `ProfilePreviewResponse.sectionStatuses` and `.noEvidenceReasons` | `extracted`, `empty_no_evidence`, `failed_provider`, `failed_validation`, or neutral not-built presentation. |

## Contract boundaries

- The only current Trace route family is workspace model-call list/detail.
- Profile Build and Persona Chat use narrow business status/context DTOs; those
  DTOs must never expose model input/output or a legacy Trace envelope.
- `completed_partial`, `failed`, and `cancelled` are terminal Profile Build
  outcomes. Pollers must not wait for them to change.
- Trace list rows are metadata-only. Complete redacted input/output is available
  only from the ownership-checked detail response backed by the current
  canonical snapshot.
- Legacy nested Profile Build/Chat Trace routes, mixed Trace Console DTOs,
  compatibility redirects, and object-key payload DTOs are not current
  contracts and must not reappear in Product API, Next proxies, or Postman.
