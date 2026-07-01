# PersonaMemory v10 UI Migration Execution Prompts

Date: 2026-07-01

Purpose: phase-by-phase execution prompts for the replacement migration. These
prompts preserve `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/`
as the authoritative task files while giving implementers a concise handoff.

## Shared Start For Every Phase

1. Read `docs/persona_memory_v10/prompts/07012100-UImigration/summary.md`.
2. Read the current phase task file under
   `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/`.
3. Run the Source Double-Check Gate from `summary.md`.
4. If the gate fails, stop and report `pwd`, `git status`, the missing path or
   mismatch, and why implementation is unsafe.
5. If the gate passes, implement only the current phase scope.
6. Preserve Product API, repositories, contracts, and Postgres-backed truth.
7. Do not keep old and target UI as parallel user-facing states.
8. Do not copy prototype DOM, inline CSS, or prototype-local mutation logic from
   `docs/reference/UI_design/`.
9. Run the checks required by the current task file.
10. In the final response, include Current UI decommission status.

## Phase 0 Prompt: Source Alignment And Plan Lock

Task file: `s1.md`

Implement only docs under `docs/audit/`.

Required output:
- `docs/audit/ui-migration-phase-plan.md`
- `docs/audit/ui-migration-execution-prompts.md`
- `docs/audit/screen-to-contract-matrix.md`
- `docs/audit/current-ui-decommission-map.md`

Do not edit product code under `apps/` or `packages/`.

Checks:

```bash
git diff --check
git status --short
```

## Phase 1 Prompt: AppShell, Workbench Landing, Workspace Home

Task file: `s2.md`

Implement a route-level replacement of the current light shell and workspace
home composition with the Observatory shell. Preserve existing workspace APIs
and add only the smallest read-only summary/read-model work required for
truthful module status and activity.

Likely files:
- `apps/web/app/page.tsx`
- `apps/web/app/workspaces/[workspaceId]/page.tsx`
- `apps/web/src/shell/*`
- `apps/web/src/workspaces/*`
- shared web UI primitives
- `packages/contracts` and `apps/api` only if a typed workspace summary endpoint
  is required

Tests and checks come from `s2.md`. Browser validation for `/` and
`/workspaces/[workspaceId]` is required.

## Phase 2 Prompt: Import And Roles / Speaker Binding

Task file: `s3.md`

Replace Import and Role Registry page composition with Observatory-aligned
forms, result panels, source lists, binding decisions, and processed history.
Preserve real source import, role registry, source speaker, binding, and pending
source delete APIs.

Raw text input is allowed only in import flows and explicit transcript import.
Do not display raw source outside import/result/trace-scoped surfaces.

## Phase 3 Prompt: Profile Build Explainability

Task file: `s4.md`

Replace the Profile Build route with a user-facing Observatory readiness and run
view backed by current source, role, build run, and trace read models.

Do not modify extraction, verification, merge, version, or retention semantics.
Do not expose raw provider payloads in the product UI.

## Phase 4 Prompt: Profile Preview, Version History, Restore

Task file: `s5.md`

Replace Profile Preview with a five-domain Observatory dashboard, active target
selector, active/historical version context, and safe restore workflow if backed
by Product API. Restore must move `PersonaHead.activeCommitId` and write audit;
it must not create a new `PersonaVersionCommit`.

Do not expose raw source text or provider trace content in Preview.

## Phase 5 Prompt: Persona Chat And Explicit Chat Transcript Import

Task file: `s6.md`

Replace chat landing and session pages with Observatory contact/session layout,
thread, composer, memory/status panel, backend-owned reply status chips, trace
links, and explicit transcript import policy/result/history where data-backed.

Ordinary chat must not update long-term memory. The final provider response must
not own `replyStatus`.

## Phase 6 Prompt: Trace Console Overview And Detail

Task file: `s7.md`

Replace Trace Console overview and chat trace detail with Observatory read-only
timeline/detail composition. Add
`/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` only as a
read-only page using the existing profile-build trace detail API.

No write, repair, replay, manual DTO, or `/test` surface is allowed.

## Phase 7 Prompt: QA, Regression, Evidence Pack

Task file: `s8.md`

Create `docs/audit/ui-migration-evidence-pack.md`, run the required automated
checks, perform browser smoke where the environment allows it, and record
remaining gaps as P0 blocker, P0, P1, or Do-not-build.

The No Dual UI Gate must prove each P0 route has exactly one active
user-facing implementation and that old/current UI is not reachable through
routes, tabs, query params, env flags, feature flags, or hidden fallbacks.
