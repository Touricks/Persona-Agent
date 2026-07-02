# PersonaMemory Core Architecture Package

Status: Accepted synthesis
Owner: PersonaMemory maintainers
Last Updated: 2026-07-02
Applies To: PersonaMemory v10 developer handoff, judge review, post-migration UI QA, and follow-up planning
Depends On: `docs/persona_memory_v10/`
Blocks: release or demo claims that need a readable current system overview
Decision State: Accepted

## 1. Purpose

`docs/core/` is the readable architecture package for developers and evaluators.
It is generated from the current PersonaMemory v10 source documents under
`docs/persona_memory_v10/`, plus implementation summaries under
`docs/logs/task_summary/` when they correct stale source facts.

The source package remains the detailed domain archive. This package is the
handoff view: concise enough for judging and UI migration, but concrete enough
to guide engineering work.

This package now includes the Phase 1 through Phase 7 UI migration outcome from
`docs/audit/ui-migration-evidence-pack.md` and task summaries `045` through
`051`.

## 2. Reading Order

1. `product/original_prd.md`
2. `product/product_scope_v1.md`
3. `product/prd_traceability_v1.md`
4. `architecture/domain_v1.md`
5. `architecture/runtime_flow_v1.md`
6. `architecture/frontend_v1.md`
7. `architecture/backend_v1.md`
8. `architecture/agent_v1.md`
9. `contracts/contract_mapping_v1.md`
10. `testing/test_strategy_v1.md`
11. `testing/e2e_plan_v1.md`
12. `implementation/runbook_local_dev.md`
13. `implementation/slices/ui_migration_readiness_v1.md`
14. `implementation/slices/chat_deepagent_calibration_v1.md`
15. `migration/persona_memory_v10_to_core_20260701.md`

## 3. Directory Map

```text
docs/core/
  product/          Product scope and PRD traceability.
  decisions/        Accepted ADR index and decision template.
  contracts/        API, DTO, Postman, and route mapping.
  architecture/     Domain, runtime, backend, frontend, agent, and security boundaries.
  implementation/   Local runbook and UI migration status slice.
  testing/          Quality gates and browser/API smoke plan.
  migration/        Source coverage, refresh history, and readiness reports.
```

## 4. Current System Summary

PersonaMemory builds Persona Agents from conversation sources. A user creates a
workspace, imports conversations, binds source speakers to workspace roles,
classifies roles as `target`, `context`, or `other`, builds a five-domain
PersonaDocument for target roles, previews the active PersonaDocument, and chats
with the target through a DeepAgent/toolcall runtime.

Current implemented surfaces include:

- Workbench landing and workspace CRUD/bulk delete.
- Workspace home/module launcher.
- Source import for Feishu text and canonical JSONL.
- Role Registry with pending/processed source separation and speaker binding.
- Profile Build workflow, explainability, extraction, verification, merge,
  version save, retention cleanup, and Trace detail.
- Profile Preview dashboard for active five-domain PersonaDocuments.
- Persona Chat session start, durable message API, provider-backed reply worker,
  chat Trace detail, and explicit chat transcript import.
- Read-only Trace Console.

The Phase 1 through Phase 7 UI replacement migration is complete for these P0
surfaces. Active workspace routes render the target-state Observatory-style UI
without old/new feature flags, query modes, or parallel legacy route variants.
Root compatibility routes `/import`, `/roles`, `/profile`, `/chat`, and `/trace`
are workspace-selection blockers only.

## 5. Current Evidence

- Final evidence pack: `docs/audit/ui-migration-evidence-pack.md`
- Phase plan and follow-ups: `docs/audit/ui-migration-phase-plan.md`
- Screen-to-contract matrix: `docs/persona_memory_v10/ui/screen_to_contract_matrix.md`
- Per-phase summaries: `docs/logs/task_summary/045-ui-migration-phase1-workspace-home.md` through `docs/logs/task_summary/051-ui-migration-phase7-qa-evidence.md`

## 6. Non-Negotiable Boundaries

- Postgres is durable product truth.
- Redis/BullMQ is runtime transport only.
- DeepAgent orchestrates tools; it does not own memory truth.
- Trace Console is read-only and data-backed.
- Ordinary Persona Chat does not update long-term memory.
- Explicit chat transcript import follows the source -> profile build -> merge
  -> version workflow.
- Raw source text is discarded/redacted after successful merge when retention
  policy requires it.
- Persona Agent is a source-grounded product representation, not the real person.
