# PersonaMemory v10 UI Migration Phase Plan

Date: 2026-07-01

Status: Phase 7 QA/regression evidence complete

Primary sources:
- UI target source: `docs/reference/UI_design/`
- Technical/current-state docs: `docs/core/`
- Product docs: `docs/persona_memory_v10/product/`
- Audit report: `docs/audit/2026-07-01-persona-memory-v10-ui-migration-audit.md`
- Phase task prompts: `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/`

## Source Double-Check Gate

The migration must start every phase by running the gate from
`docs/persona_memory_v10/prompts/07012100-UImigration/summary.md`:

```bash
pwd
git status --short --branch
find docs/reference/UI_design -maxdepth 4 -type f | sort | sed -n '1,120p'
find docs/core -maxdepth 4 -type f | sort | sed -n '1,160p'
find docs/persona_memory_v10/product -maxdepth 4 -type f | sort | sed -n '1,160p'
find apps packages -maxdepth 3 -name package.json -print | sort
```

The gate passes only when the current checkout is the PersonaMemory v10 repo,
the three source packages exist, and the app stack includes `apps/web`,
`apps/api`, `apps/worker`, `packages/contracts`, `packages/db`,
`packages/persona-core`, and `packages/deepagent-runtime` or the current
equivalent package names.

If the gate fails, stop immediately. Do not create routes, DTOs, placeholder
components, fake UI, or product code.

## Non-Negotiable Migration Shape

This is a target-state replacement migration. Active P0 routes must render one
Observatory-style implementation, not an old UI plus a new UI mode.

Allowed to preserve:
- Product API calls, Zod contracts, repository-backed read models, and DTO
  parsing.
- Data hooks, API clients, and behavior tests that remain valid.
- Accessibility behavior compatible with the target UI.

Not allowed to preserve as active user-facing UI:
- Current light operational shell.
- Current route-level page composition.
- Old generic module cards and static status chips.
- Old ID-heavy copy as primary information architecture.
- Feature flags, query params, tabs, hidden legacy modes, or alternate routes
  that expose the previous UI.

When old visual components contain useful data logic, extract that logic into a
hook/client/helper first, then retire the rendered old component.

## Phase Order

| Phase | Source task file | Scope | Backend/API work | Frontend work | Validation | Rollback notes |
|---|---|---|---|---|---|---|
| Phase 0 | `s1.md` | Source alignment and plan lock | None | None | `git diff --check`, `git status --short` | Revert only docs under `docs/audit/`. |
| Phase 1 | `s2.md` | AppShell, Workbench Landing, Workspace Home, module status/activity read model | Add the smallest read-only workspace summary endpoint/DTO only if current counts are insufficient | Observatory shell tokens, navigation, catalog cards, workspace home cards, shared primitives | Typecheck, test, lint, drift scans, browser smoke for `/` and `/workspaces/[workspaceId]` | Restore previous route files only if no old/new dual UI remains; otherwise block and rework. |
| Phase 2 | `s3.md` | Import and Roles / Speaker Binding | Reuse source/role APIs; add display fields only if current read models lack required source history | Dark Observatory import form, result panel, role registry, source speaker binding, processed history | Typecheck, test, lint, role/source drift scans, browser import/binding smoke | Keep Product API semantics; revert visual layer only after preserving data hooks. |
| Phase 3 | `s4.md` | Profile Build explainability | Reuse profile-build and trace detail APIs; add labels/read-model fields only if needed | Build readiness, seven-step timeline, five-domain progress, candidate/rejection/merge/version/retention summaries | Typecheck, test, lint, provider payload scans, provider readiness check, browser build smoke | Revert UI timeline/readiness changes; do not change workflow semantics. |
| Phase 4 | `s5.md` | Profile Preview, Version History, Restore | Add safe restore Product API if missing; route must move `PersonaHead.activeCommitId` and write audit only | Five-domain dashboard, target selector, version timeline, restore confirmation | Typecheck, test, lint, restore/head audit scans, browser preview/restore smoke | Disable restore UI only by removing it; do not keep fake restore state. |
| Phase 5 | `s6.md` | Persona Chat and explicit chat transcript import | Harden chat role filtering if needed; reuse chat/session/import APIs | Chat landing, session list, split chat layout, backend-owned reply status, memory context, explicit import policy/result | Typecheck, test, lint, replyStatus/memory-write scans, browser chat/import smoke, Postman chat smoke | Revert UI only; ordinary chat must still not write long-term memory. |
| Phase 6 | `s7.md` | Trace Console overview and detail | Add standalone read-only profile-build trace page if missing; no write APIs | Observatory trace timeline, filters, read-only drawer/detail, chat detail migration | Typecheck, test, lint, no-write trace scans, browser trace smoke | Remove trace detail UI route if it cannot stay read-only. |
| Phase 7 | `s8.md` | QA, regression, evidence pack | None unless trivial test/doc fixes | Browser smoke evidence and final gap register | Full required checks, Playwright/browser smoke, no dual UI gate | Defer unresolved items to P0 blocker/P0/P1/Do-not-build register. |

## Phase Completion Status

| Phase | Status | Evidence |
|---|---|---|
| Phase 0 | Done | Source alignment and plan artifacts under `docs/audit/`. |
| Phase 1 | Done | `docs/logs/task_summary/045-ui-migration-phase1-workspace-home.md` |
| Phase 2 | Done | `docs/logs/task_summary/046-ui-migration-phase2-import-roles.md` |
| Phase 3 | Done | `docs/logs/task_summary/047-ui-migration-phase3-profile-build.md` |
| Phase 4 | Done | `docs/logs/task_summary/048-ui-migration-phase4-profile-preview-restore.md` |
| Phase 5 | Done | `docs/logs/task_summary/049-ui-migration-phase5-chat-import.md` |
| Phase 6 | Done | `docs/logs/task_summary/050-ui-migration-phase6-trace-console.md` |
| Phase 7 | Done | `docs/audit/ui-migration-evidence-pack.md` |

## Deferred Follow-up Register

| Item | Classification | Follow-up |
|---|---|---|
| Dedicated Persona Agent card/read model | P1 | Add only if future product scope needs first-class agent settings/status beyond active profile readiness. |
| Chat role-list filtering hardening | P1 safety | Filter `PersonaChatReadRepository.listWorkspaceRoleRows()` to target/context before richer role-resolution UX. |
| Queue runtime/docs alignment | P1 ops | Clarify consolidated `profile-build` worker runtime versus dedicated queue contract names. |
| Raw-id polish in secondary audit/detail surfaces | P1 | Keep ids secondary/copyable in trace/audit surfaces; avoid primary UX labels. |
| Hydration suppression hardening | P1 | Current browser hydration check passes; narrow further only with separate SSR/style hardening scope. |
| Local pnpm shell alignment | P1 ops | Continue using `npx -y pnpm@9.15.4 ...` until shell pnpm matches root package manager bounds. |
| Full repeatable Playwright E2E script | P1 quality | Existing script covers hydration only; implement route workflow smoke when CI/browser budget allows. |
| Newman/Postman runner | P1 quality | Install or run Newman in CI for versioned collections. |

## Do-Not-Build Register

- Agentopia simulation.
- Rewards, MBTI, Big Five, numeric personality traits, or proactive sending.
- Trace Console write, repair, replay, or manual DTO construction.
- `/test` route.
- Ordinary Persona Chat automatic long-term memory writes.
- Final-response-owned `replyStatus`.

## Speckit-Style Task List

Phase 0 tasks are docs-only and must complete before product code work:

- [ ] T001 Read `docs/audit/2026-07-01-persona-memory-v10-ui-migration-audit.md` and extract P0 surfaces, blockers, opportunities, screen-to-contract evidence, and recommended phases.
- [ ] T002 Create or update `docs/audit/ui-migration-phase-plan.md` with source gate, scope, non-goals, likely files, validation, rollback, and open decisions.
- [ ] T003 Create or update `docs/audit/ui-migration-execution-prompts.md` with phase-by-phase implementation prompts tied to `s1.md` through `s8.md`.
- [ ] T004 Create or update `docs/audit/screen-to-contract-matrix.md` using `docs/reference/UI_design/`, `docs/core/`, and `docs/persona_memory_v10/product/`.
- [ ] T005 Create `docs/audit/current-ui-decommission-map.md` and classify every P0 current visual component.
- [ ] T006 Run `git diff --check` and `git status --short`.

## Open Decisions

| Decision | Current recommendation | Owner | Deadline |
|---|---|---|---|
| Whether Version Restore is P0 in this migration | Treat as P0 for Phase 4 if Product API can safely move head and write audit without creating a new commit; otherwise record as P0 blocker. | Product + engineering | Before Phase 4 implementation |
| Whether Persona Agent Card remains partial/P1 or gets a small read model in Phase 5 | Keep dedicated card/read-model as P1 unless Phase 5 finds existing profile/head/session data can support a small truthful card without new semantics. | Product | Before Phase 5 implementation |
| Whether Profile Build trace detail gets a standalone route in Phase 6 or earlier | Keep standalone route in Phase 6 unless Phase 3 build navigation requires it for failed/run detail trace links. | Engineering | End of Phase 3 |
| Whether broad `suppressHydrationWarning` needs hardening in Phase 1 | Keep only if documented as extension/html mutation protection and browser hydration checks stay clean. | Web engineering | End of Phase 1 |

## Global Non-Goals

- Do not create browser-local product truth.
- Do not add mock/fake/stub/dummy product state to P0 UI paths.
- Do not create `/test`, manual DTO builders, Trace write actions, or product repair/replay controls.
- Do not make ordinary Persona Chat update long-term memory.
- Do not let final chat response own or overwrite `replyStatus`.
- Do not implement Agentopia simulation, reward, MBTI, Big Five, numeric trait,
  proactive sending, or other P1/P2 features in the P0 migration.
