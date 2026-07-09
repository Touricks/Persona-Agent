---
type: feat
scope: web
layers: [web, docs]
status: completed
date: 2026-07-02
---

# UI Migration Status Slice

Status: Accepted post-migration synthesis
Owner: Frontend and product maintainers
Last Updated: 2026-07-02
Applies To: Phase 1-7 UI migration evidence and follow-up scoping
Depends On: `docs/core/architecture/frontend_v1.md`
Blocks: target-state UI completion claims without evidence
Decision State: Accepted

## 1. Goal

Record the completed target-state replacement migration for P0 UI routes and
keep remaining follow-ups separated from the already-delivered P0 scope.

## 2. Phase Map

| Phase | Task file | Status | Evidence |
|---|---|---|---|
| Phase 0 | `s1.md` | Done | `docs/audit/ui-migration-phase-plan.md` |
| Phase 1 | `s2.md` | Done | `docs/logs/task_summary/045-ui-migration-phase1-workspace-home.md` |
| Phase 2 | `s3.md` | Done | `docs/logs/task_summary/046-ui-migration-phase2-import-roles.md` |
| Phase 3 | `s4.md` | Done | `docs/logs/task_summary/047-ui-migration-phase3-profile-build.md` |
| Phase 4 | `s5.md` | Done | `docs/logs/task_summary/048-ui-migration-phase4-profile-preview-restore.md` |
| Phase 5 | `s6.md` | Done | `docs/logs/task_summary/049-ui-migration-phase5-chat-import.md` |
| Phase 6 | `s7.md` | Done | `docs/logs/task_summary/050-ui-migration-phase6-trace-console.md` |
| Phase 7 | `s8.md` | Done | `docs/audit/ui-migration-evidence-pack.md` and `docs/logs/task_summary/051-ui-migration-phase7-qa-evidence.md` |

## 3. Current Target UI State

Active target-state routes cover:

- Workbench Landing and Workspace Home.
- Import and Roles / Speaker Binding.
- Profile Build explainability.
- Profile Preview, version timeline, and restore-head confirmation.
- Persona Chat and explicit chat transcript import confirmation.
- Trace overview, Chat Trace detail, Message Trace detail, and Profile Build Trace detail.

Root compatibility routes `/import`, `/roles`, `/profile`, `/chat`, and `/trace`
render workspace-selection blockers only. They do not render old module pages.

## 4. Hard Boundaries

- Keep Trace read-only.
- Keep Profile Preview read-only.
- Keep Persona Chat ordinary messages from updating memory.
- Keep explicit chat import confirmation.
- Keep data-backed selectors for workspace, roles, sources, commits, and sessions.
- Keep raw source text out of long-term preview surfaces.

## 5. Evidence And Follow-ups

The Phase 7 evidence pack records provider readiness, API health, browser smoke,
`typecheck`, `test`, `lint`, `web:check`, `web:hydration-check`, `git diff
--check`, safety scan classification, no-dual-UI verification, and Current UI
decommission.

Remaining P1 work is explicitly outside the completed P0 migration:

- full repeatable Playwright E2E workflow script;
- Newman/Postman runner;
- dedicated Persona Agent card/read model if future product scope needs it;
- chat role-list filtering hardening;
- raw-id polish in secondary audit/detail surfaces;
- queue runtime/docs alignment.

## 6. Post-Migration Increments (2026-07-02 Addendum)

Two implementation batches landed after Phase 7; they refine the migrated UI
without reopening the P0 replacement scope (evidence: task summary 052, 299
passing tests, hydration check, browser verification):

1. Async failure visibility and chat reply polling (worker exhaustion ->
   durable failed states; chat page polls response-status). Documented in
   `docs/core/architecture/runtime_flow_v1.md` and `backend_v1.md`.
2. Workspace name 15-character limit (+ data migration 0003), sidebar
   active-profile commit line, collapse-to-newest + draggable Expand dialog on
   six surfaces, and user-facing terminology cleanup. Documented in
   `docs/core/architecture/frontend_v1.md` and `product/product_scope_v1.md`.

Hard boundaries in section 4 are unchanged and were re-verified: Trace stays
read-only including inside its Expand dialog, and collapse never hides the
Roles pending work queue.
