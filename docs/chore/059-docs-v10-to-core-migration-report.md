---
type: chore
scope: docs
layers: [docs]
status: completed
date: 2026-07-02
---

# Migration Report: PersonaMemory v10 Source Docs To Core Package

> 注（2026-07-06）：本报告为历史迁移记录，正文中的 docs/persona_memory_v10/* 路径已随文档重整失效；新旧路径对照见同目录 `docs_reorg_20260706.md`。

Status: Accepted synthesis
Owner: Architecture maintainers
Last Updated: 2026-07-02
Applies To: `docs/core/` developer and judge handoff package
Depends On: `docs/persona_memory_v10/`
Blocks: UI migration and demo claims without readable architecture evidence
Decision State: Accepted

## 1. Summary

This migration creates `docs/core/` as the readable developer/evaluator package
for the current PersonaMemory v10 implementation.

The detailed source package remains `docs/persona_memory_v10/`. The new core
package is a synthesis, not a replacement source of truth. It is designed for:

- developers planning UI follow-up work;
- evaluators who need a concise system map;
- future agents that need route, contract, runtime, and validation context
  without reading every prompt and task log first.

## 2. Routing Decision

| Item | Decision |
|---|---|
| Task type | Architecture migration / documentation readiness. |
| Source docs | `docs/persona_memory_v10/**` plus current implementation summaries in `docs/logs/task_summary/030-044-*.md`. |
| Target docs | `docs/core/`. |
| Target audience | Developers, judges, UI migration implementers. |
| Rewrite style | Human-readable synthesis with current implementation reality called out. |
| Source deletion | Not allowed. `docs/persona_memory_v10/` remains the generation source. |
| Gitignore update | Not needed. `docs/core/` is intended to be tracked. |

## 3. Source Inventory

| Source | Role in migration | Status |
|---|---|---|
| `docs/persona_memory_v10/README.md` | Source package overview and package intent. | Covered. |
| `docs/persona_memory_v10/MANIFEST.md` | Source package manifest. | Covered. |
| `docs/persona_memory_v10/product/PRD_v10.md` | Product source of truth, lifecycle, boundaries, quality gates. | Covered. |
| `docs/persona_memory_v10/product/Agentopia_mapping_v10.md` | Product mapping and five-domain framing. | Covered. |
| `docs/persona_memory_v10/product/Appendix_v10_quality_roadmap.md` | Quality roadmap. | Covered through testing docs. |
| `docs/persona_memory_v10/adr/ADR-001-007*.md` | Durable product and architecture decisions. | Covered in `decisions/` and architecture docs. |
| `docs/persona_memory_v10/architecture/techstack/00-system-overview.md` | System overview and truth hierarchy. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/01-contracts-dto.md` | DTO ownership and contract vocabulary. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/02-persistence-postgres.md` | Durable schema and transaction boundaries. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/03-redis-worker-runtime.md` | Queue/outbox/worker runtime. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/04-deepagent-toolcall-runtime.md` | DeepAgent orchestration boundary. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/05-profile-build-workflow.md` | Profile Build extraction, verification, merge, version, retention. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/06-versioning-retention-restore.md` | Versioning and retention. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/07-trace-console-local-workspaces.md` | Read-only trace and local workspace behavior. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/08-prompt-tool-surface-registry.md` | Provider prompt/tool surface. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/09-testing-quality-gates.md` | Testing and release gates. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/10-codex-implementation-playbook.md` | Implementation prompt discipline. | Covered through runbook/testing. |
| `docs/persona_memory_v10/architecture/techstack/11-technical-stack-and-preflight.md` | Stack and provider preflight. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/12-local-runtime-commands.md` | Local runtime command suite. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/13-postman-chat-trace-observability.md` | Postman and local trace observability. | Covered. |
| `docs/persona_memory_v10/architecture/techstack/14-chat-session-message-api.md` | Chat session/message API. | Covered. |
| `docs/persona_memory_v10/architecture/workspace-module/*.md` | Workspace route split, bulk delete, binding reports. | Covered in product/frontend/backend maps. |
| `docs/persona_memory_v10/prompts/07011230-frontend-design/design-prd.md` | UI route/data-field report and visual system. | Covered, with stale implementation facts corrected from task reports. |
| `docs/persona_memory_v10/prompts/07011800-chatmodule/s1-s4.md` | Chat module planning prompts. | Covered through chat architecture and contract maps. |
| `docs/logs/task_summary/030-044-*.md` | Current implementation state after role/profile/chat work. | Covered as implementation evidence. |
| Current route files under `apps/web`, `apps/api`, `apps/worker` | Live route/runtime reality. | Used as implementation check, not copied. |

## 4. Target Inventory

| Target | Purpose | Status |
|---|---|---|
| `docs/core/README.md` | Entry point and reading order. | Created. |
| `docs/core/product/original_prd.md` | PRD source index and one-line product framing. | Created. |
| `docs/core/product/product_scope_v1.md` | In/out scope, lifecycle, UI principle. | Created. |
| `docs/core/product/prd_traceability_v1.md` | PRD goals mapped to implementation evidence. | Created. |
| `docs/core/decisions/README.md` | ADR index. | Created. |
| `docs/core/decisions/ADR-template.md` | Future decision template. | Created. |
| `docs/core/architecture/domain_v1.md` | Domain ownership and core enums. | Created. |
| `docs/core/architecture/runtime_flow_v1.md` | Browser/API/service/repository/worker flow. | Created. |
| `docs/core/architecture/backend_v1.md` | Backend process, package, and dependency map. | Created. |
| `docs/core/architecture/frontend_v1.md` | Route IA and UI migration constraints. | Created. |
| `docs/core/architecture/agent_v1.md` | DeepAgent/provider/chat boundary. | Created. |
| `docs/core/architecture/security_v1.md` | Privacy, retention, trace, and provider secrecy. | Created. |
| `docs/core/contracts/contract_mapping_v1.md` | Product API and DTO family map. | Created. |
| `docs/core/contracts/openapi.yaml` | Human-readable route skeleton. Runtime truth remains `/openapi.json`. | Created. |
| `docs/core/contracts/examples/README.md` | Example fixture guidance. | Created. |
| `docs/core/contracts/postman/postman_newman_v1.md` | Postman/Newman policy summary. | Created. |
| `docs/core/contracts/postman/fixtures/README.md` | Fixture safety rules. | Created. |
| `docs/core/testing/test_strategy_v1.md` | Test layers and drift scans. | Created. |
| `docs/core/testing/e2e_plan_v1.md` | Browser/E2E smoke path. | Created. |
| `docs/core/implementation/runbook_local_dev.md` | Local dev commands and provider gate. | Created. |
| `docs/core/implementation/slices/ui_migration_readiness_v1.md` | UI migration status and follow-up slice. | Created; refreshed after Phase 7. |
| `docs/core/migration/persona_memory_v10_to_core_20260701.md` | This migration report. | Created. |

## 5. Part Audit

The source package was not moved wholesale. Each durable source section was
mapped into a readable core doc:

| Source part | Core destination | Notes |
|---|---|---|
| PRD one-liner, positioning, current version objective | `product/original_prd.md`, `product/product_scope_v1.md` | Summarized for judging/demo framing. |
| Product boundaries and safety copy | `product/product_scope_v1.md`, `architecture/security_v1.md` | Preserves "Persona Agent is not the real person" boundary. |
| Core concepts: source, speaker, role, profile class, Persona Agent | `architecture/domain_v1.md` | Reframed as workspace-scoped domain map. |
| User-facing modules and product lifecycle | `product/product_scope_v1.md`, `architecture/frontend_v1.md` | Converted into route and module map. |
| Five-domain PersonaDocument | `architecture/domain_v1.md`, `contracts/contract_mapping_v1.md`, `product/prd_traceability_v1.md` | Kept as five dashboard areas for preview. |
| Versioning, retention, restore | `architecture/backend_v1.md`, `architecture/security_v1.md`, `architecture/runtime_flow_v1.md` | Retention/discard policy carried forward. |
| Persona Chat and reply status | `architecture/agent_v1.md`, `contracts/contract_mapping_v1.md` | Preserves toolcall boundary and no ordinary chat-to-memory writes. |
| Trace and audit | `architecture/runtime_flow_v1.md`, `architecture/security_v1.md`, `testing/test_strategy_v1.md` | Trace remains read-only. |
| DTO standards | `contracts/contract_mapping_v1.md`, `architecture/domain_v1.md` | Summarized rather than duplicating all DTO fields. |
| Postgres persistence | `architecture/backend_v1.md`, `architecture/domain_v1.md` | Table families summarized for handoff. |
| Redis/BullMQ runtime | `architecture/runtime_flow_v1.md`, `architecture/backend_v1.md` | Postgres outbox remains durable truth. |
| DeepAgent and prompt/tool registry | `architecture/agent_v1.md` | Keeps provider output behind contracts/verifier. |
| Testing quality gates | `testing/test_strategy_v1.md`, `testing/e2e_plan_v1.md` | Adds browser/Postman policy alignment. |
| Frontend design PRD | `architecture/frontend_v1.md`, `implementation/slices/ui_migration_readiness_v1.md` | Current route state corrected from later implementation reports. |
| Chat module prompts and task reports | `architecture/agent_v1.md`, `contracts/contract_mapping_v1.md`, `product/prd_traceability_v1.md` | Captures implemented chat session/message/trace/import slices. |

## 6. Non-Markdown Assets

| Asset | Handling |
|---|---|
| `docs/persona_memory_v10/prompts/.DS_Store` | Ignored as local metadata; not migrated. |
| Runtime route files under `apps/**` and `packages/**` | Used to verify route and module reality; not copied into docs. |
| Existing Postman root collections under `docs/logs/postman/` | Referenced by policy; not duplicated into `docs/core/`. |

## 7. Verification Plan

Run after migration:

```bash
git diff --check -- AGENTS.md docs/core
ruby -ryaml -e 'YAML.load_file("docs/core/contracts/openapi.yaml"); puts "openapi yaml ok"'
rg -n "Core Documentation Policy|docs/core/migration|persona_memory_v10" AGENTS.md docs/core
find docs/core -maxdepth 4 -type f | sort
```

No `pnpm typecheck`, `pnpm test`, or `pnpm lint` is required for this docs-only
package unless code changes are included in the same task.

## 8. Deletion And Drift Readiness

`docs/persona_memory_v10/` is not deletion-ready. It remains the canonical
source package for future regeneration. `docs/core/` should be refreshed from
that source package when a developer handoff, UI migration, demo, judging, or
architecture migration pass is requested.

Future drift risk:

- implementation reports can outpace product prompts;
- route maps can drift after API/UI changes;
- `docs/core/contracts/openapi.yaml` is intentionally a readable skeleton, not
  the runtime OpenAPI artifact.

Mitigation:

- keep `docs/persona_memory_v10/` as the source;
- update task summaries after implementation;
- regenerate or refresh `docs/core/` from both source docs and current route
  inventory before UI migration work begins.

## 9. 2026-07-02 UI Migration Evidence Refresh

The core package was refreshed after Phase 7 (`s8.md`) completed QA,
regression, and evidence packaging.

Additional sources covered:

| Source | Role in refresh | Status |
|---|---|---|
| `docs/persona_memory_v10/prompts/07012100-UImigration/summary.md` | Replacement migration rules and Source Double-Check Gate. | Covered. |
| `docs/persona_memory_v10/prompts/07012100-UImigration/tasks/s8.md` | Phase 7 QA/evidence task scope. | Covered. |
| `docs/audit/ui-migration-evidence-pack.md` | Final browser/API smoke, safety scans, route list, no-dual-UI result, deferred register, and Current UI decommission. | Covered. |
| `docs/audit/ui-migration-phase-plan.md` | Phase 0-7 final status and follow-up register. | Covered. |
| `docs/logs/task_summary/045-051-*.md` | Per-phase implementation and validation summaries. | Covered. |
| `docs/persona_memory_v10/ui/screen_to_contract_matrix.md` | Active Trace screen-to-contract mapping. | Covered. |

Docs refreshed:

- `README.md`
- `docs/core/README.md`
- `docs/core/product/product_scope_v1.md`
- `docs/core/product/prd_traceability_v1.md`
- `docs/core/architecture/frontend_v1.md`
- `docs/core/contracts/contract_mapping_v1.md`
- `docs/core/contracts/openapi.yaml`
- `docs/core/testing/e2e_plan_v1.md`
- `docs/core/implementation/slices/ui_migration_readiness_v1.md`
- `docs/core/migration/persona_memory_v10_to_core_20260701.md`

Refresh result:

- Phase 7 is recorded as `s8.md`.
- Phase 1 through Phase 7 are documented as complete for the P0 target-state UI
  replacement scope.
- Profile Preview restore-head and Profile Build trace detail are present in the
  core contract/route docs.
- Deferred P1 and Do-not-build items remain separated from P0 completion.
- Root compatibility module routes are documented as workspace-selection
  blockers only, not legacy UI implementations.

## 10. 2026-07-02 Post-Migration Increment Refresh

The core package was refreshed again after two post-Phase-7 implementation
batches landed on `0630_v10_s2` (task summary
`docs/logs/task_summary/052-failure-visibility-and-ui-refinements.md`):

1. Async failure visibility: BullMQ job-exhaustion propagation
   (`onJobExhausted`, `WorkerUnrecoverableError` fast-fail,
   `markProfileBuildRunFailed`, `markFailedFinalByJobId`) plus Persona Chat
   reply polling in the web UI.
2. UI refinements: workspace display-name 15-character limit with data
   migration `0003_workspace_display_name_limit.sql`, sidebar active-profile
   commit line backed by the workspace detail `activeProfile` field, the
   collapse-to-newest + draggable Expand dialog pattern on six surfaces, and
   the user-facing terminology cleanup (`PersonaDocument` rendered as "Persona
   profile" / "profile version").

Docs refreshed in this pass: `docs/core/README.md`,
`architecture/runtime_flow_v1.md`, `architecture/backend_v1.md`,
`architecture/frontend_v1.md`, `contracts/contract_mapping_v1.md`,
`contracts/openapi.yaml`, `product/product_scope_v1.md`,
`product/prd_traceability_v1.md`, `testing/test_strategy_v1.md`,
`testing/e2e_plan_v1.md`, `decisions/README.md`,
`implementation/slices/ui_migration_readiness_v1.md`, and this report.

Known implementation gaps intentionally documented as still open (not fixed):
root route `/` placeholder, Import submit button position, Trace Console date
formatter timezone. See
`docs/audit/claude/20260702_ui_gap_attribution_report.md`.
