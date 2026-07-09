# PersonaMemory Core Architecture Package

Status: Accepted synthesis
Owner: PersonaMemory maintainers
Last Updated: 2026-07-06
Applies To: PersonaMemory v10 developer handoff, agent context loading, judge review, and follow-up planning
Depends On: ADR sources in `decisions/`, techstack standards in `architecture/techstack/`, module docs in `architecture/modules/`
Blocks: release or demo claims that need a readable current system overview
Decision State: Accepted

## 1. Purpose

`docs/core/` is the **single source of truth** shared by developers and AI
agents. Since the 2026-07-06 docs reorg, the former source package
`docs/persona_memory_v10/` is dissolved: its still-valid content lives here
(ADRs in `decisions/`, numbered techstack standards in
`architecture/techstack/`, module docs in `architecture/modules/`, PRD in
`product/`), and its one-off execution records live in `docs/archive/`.
`docs/customers/` holds purpose-written customer-facing docs (system intro +
deployment guide), not internal originals. Mapping table:
`migration/docs_reorg_20260706.md`.

Documents carry a `Status:` header. `current (audited 2026-07-06)` means the
content was checked against ADR-008~019 and the code as of that date;
`partially superseded` headers name the superseding document — follow the
pointer, do not trust the stale section.

## 2. Reading Order

1. `product/original_prd.md` → `product/product_scope_v1.md` → `product/prd_traceability_v1.md`
2. `architecture/domain_v1.md` → `runtime_flow_v1.md` → `frontend_v1.md` → `backend_v1.md` → `agent_v1.md` → `security_v1.md`
3. `decisions/README.md`（ADR-001~019 索引；原文与 Addendum 同目录）
4. `architecture/techstack/00`–`14`（编号技术标准；10/13 已归档）
5. `architecture/modules/`（chat / personaBuild / evaluation / transfer 现行模块文档）
6. `contracts/contract_mapping_v1.md`、`contracts/openapi.yaml`、`contracts/screen-to-contract-matrix.md`
7. `testing/test_strategy_v1.md`、`testing/e2e_plan_v1.md`
8. `implementation/runbook_local_dev.md`、`implementation/slices/ui_migration_readiness_v1.md`
9. `migration/`（迁移与重整历史记录）

## 3. Directory Map

```text
docs/core/
  product/          PRD_v10.md original + product scope and PRD traceability (internal product truth).
  decisions/        ADR-001~019 source files (with addenda) + index README + template.
  contracts/        API route mapping, OpenAPI skeleton, screen-to-contract matrix, Postman fixtures.
  architecture/     Synthesis docs (*_v1.md) + techstack/ numbered standards + modules/ per-module docs.
    techstack/      00-14 numbered standards (audited 2026-07-06; 10/13 archived, see docs/archive/techstack/).
    modules/
      chat/         E-series execution plan (authority), cost-constraint CLAUDE.md, chat PRD/roadmap,
                    agentopia-mapping, quality_roadmap (acceptance fixtures: fixtures/chat-acceptance/).
      personaBuild/ build-merge framework review (current guidance).
      evaluation/   eval roadmap + E1-E4 implementation plan (dataset: eval/data/).
      transfer/     backend design (routes/contracts/tx/embedding queue) + frontend design decisions
                    (PRD: product/PRD_transfer_v1.md; ADR-020 incl. 2026-07-07 addendum).
  implementation/   Local runbook and UI migration readiness slice.
  testing/          Quality gates and browser/API smoke plan.
  migration/        persona_memory_v10→core migration report (2026-07-01, historical) + docs reorg record (2026-07-06).
```

Workspace 模块无独立现行文档：其真值分散在 `frontend_v1.md`、`backend_v1.md`
与 `contracts/contract_mapping_v1.md`；历史 spec 见 `docs/archive/workspace-module/`。

## 4. Current System Summary

PersonaMemory builds Persona Agents from conversation sources. A user creates a
workspace, imports conversations, binds source speakers to workspace roles,
classifies roles as `target`, `context`, or `other`, builds a five-domain
PersonaDocument for target roles, previews the active PersonaDocument, and chats
with the target through the DeepAgent orchestrator (implemented on LangChain
`createReactAgent` with tool surface v2 — see `architecture/agent_v1.md`).

Current implemented surfaces include:

- Workbench landing and workspace CRUD/bulk delete. Workspace display names are
  limited to 15 characters (enforced at contracts, API, and input layer).
- Workspace home/module launcher. The sidebar identity card shows the newest
  active profile commit (`Profile commit #N`) or `No profile version yet`.
- Source import for Feishu text and canonical JSONL.
- Role Registry with pending/processed source separation and speaker binding.
- Profile Build workflow (per-section extraction, deterministic verify,
  structured merge, version save, retention cleanup) with agentic runtime
  available behind `PROFILE_BUILD_RUNTIME` (`fixed` remains default, ADR-016).
- Profile Preview dashboard for active five-domain PersonaDocuments
  (PersonaDocument v12 memory layout since chat E2, ADR-019).
- Persona Chat: LangChain runtime, tool surface v2, memory RAG
  (Qdrant + Ark embedding, ADR-018), session identity (`interlocutorMode`),
  session precipitation (ADR-003 Addendum). Chat E1–E6 completed, E7 pending —
  see `architecture/modules/chat/`.
- Read-only Trace Console.
- Auth (email+password sessions) and workspace ownership isolation.

## 5. Current Evidence

- 验收与证据包（历史记录）：`docs/archive/audit/`、`docs/archive/chat-module/report/`、`docs/archive/personaBuild-module/report/`
- Screen-to-contract matrix: `contracts/screen-to-contract-matrix.md`（partially outdated，E7 要求刷新）
- Per-phase summaries: `docs/logs/task_summary/`

## 6. Non-Negotiable Boundaries

- Postgres is durable product truth.
- Redis/BullMQ is runtime transport only.
- DeepAgent orchestrates tools; it does not own memory truth (ADR-006/010).
- Trace Console is read-only and data-backed.
- Ordinary Persona Chat does not update long-term memory; only explicit
  import / eligible session precipitation enters the profile-build workflow
  (ADR-003 + Addendum).
- Raw source text is discarded/redacted after successful merge when retention
  policy requires it.
- Persona Agent is a source-grounded product representation, not the real person.
- Reply status is tool-owned and locked before final response (ADR-005/017).

## 7. Known Gaps (recorded 2026-07-06, not yet folded into synthesis docs)

- `frontend_v1.md` 未含 chat E6 会话身份选择 UX 与 Preview decision 列表化（增量，无冲突）。
- `testing/*` 未含 eval-harness、qdrant/RAG 降级链路的测试层。
- `contracts/openapi.yaml` 为路由骨架；运行时真值是 `GET /openapi.json`。
