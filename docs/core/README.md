# PersonaMemory Core Architecture Package

Status: Accepted synthesis
Owner: PersonaMemory maintainers
Last Updated: 2026-07-06
Applies To: PersonaMemory v10 developer handoff, agent context loading, judge review, and follow-up planning
Depends On: ADR sources in `decisions/`, techstack standards in `techstack/`, module docs in `architecture/modules/`
Blocks: release or demo claims that need a readable current system overview
Decision State: Accepted

## 1. Purpose

`docs/core/` is the **single source of truth** shared by developers and AI
agents. Since the 2026-07-06 docs reorg, the former source package
`docs/persona_memory_v10/` is dissolved: its still-valid content lives here
(ADRs in `decisions/`, numbered techstack standards in
`techstack/`, module docs in `architecture/modules/`, PRD in
`product/`), and its one-off execution records live in `docs/archive/`.
`docs/customers/` holds purpose-written customer-facing docs (system intro +
deployment guide), not internal originals. Mapping table:
`docs/chore/073-docs-reorg-20260706.md`.

Documents carry a `Status:` header. `current (audited 2026-07-06)` means the
content was checked against ADR-008~019 and the code as of that date;
`partially superseded` headers name the superseding document — follow the
pointer, do not trust the stale section.

## 2. Reading Order

1. `product/PRD_general.md`（产品总纲）→ 模块 PRD:`product/PRD_chat.md`、`product/PRD_trace.md`、`product/PRD_transfer.md`
2. `architecture/domain.md` → `runtime_flow.md` → `frontend.md` → `backend.md` → `agent.md` → `security.md`
3. `decisions/README.md`（ADR-001~022 索引；原文与 Addendum 同目录）
4. `techstack/00`–`14`（编号技术标准；10/13 已归档）
5. `architecture/modules/<module>.md`（chat / personaBuild / evaluation / transfer / i18n 每模块一页真值）
6. `contracts/contract_mapping.md`、`contracts/openapi.yaml`、`contracts/screen-to-contract-matrix.md`、`contracts/dto_index.md`
7. `testing/test_strategy.md`、`testing/e2e_plan.md`
8. `deploy/runbook_local_dev.md`（UI 迁移就绪度综述已外迁 `docs/feat/060-web-ui-migration-readiness.md`）
9. 迁移/重整历史记录已外迁 `docs/chore/059-docs-v10-to-core-migration-report.md`、`docs/chore/073-docs-reorg-20260706.md`

## 3. 结构契约（Directory Map & 纪律）

core 内每个目录的职责(新增文件须先在此登记,防无序膨胀):

```text
docs/core/
  product/          产品真值:PRD_general.md(总纲)+ PRD_<scope>.md(模块 PRD:chat / trace / transfer)。
  decisions/        ADR-001~022 原文(含 Addendum)+ 索引 README + 模板;append-only。
  contracts/        contract_mapping.md(API 路由映射)、openapi.yaml(骨架;运行时真值 GET /openapi.json)、
                    screen-to-contract-matrix.md、dto_index.md(只放指针,类型真值在 packages/contracts/src/)。
  techstack/        00-14 编号技术标准(10/13 已归档,见 docs/archive/techstack/)。
  architecture/     6 张全局视图(domain / runtime_flow / frontend / backend / agent / security)
    modules/        + <module>.md 每模块一页真值(≤1 页:现状 Status + 指向 ADR/techstack/外迁文档/代码 README)。
  deploy/           部署与运行:本地 runbook(provider gate、服务拉起);生产部署方案落位处。
  testing/          test_strategy.md、e2e_plan.md、free-input-exceptions.md、postman/(root.json 模板 + version/)。
```

三条纪律:

1. **core 只写"系统现在是什么"**;计划、进展、修复过程、证据一律进 `docs/{feat,fix,chore,test,eval}/`,进行中任务在 `docs/draft/`。
2. **每文件带 Status 头**(`Status / Last Updated / Applies To / Depends On`;单人项目省略 Owner/Blocks/Decision State)。`Depends On` 指向的文件必须存在——死引用即该文件过期的信号,发现即处理(修指针或按过期清理)。
3. **文件名不携带版本号**(`_v1` 之类);内容演进就地改写并更新 `Last Updated`,被取代则 Status 标 `superseded → 指向新文件`。

Workspace 模块无独立现行文档：其真值分散在 `frontend.md`、`backend.md`
与 `contracts/contract_mapping.md`；历史 spec 见 `docs/archive/workspace-module/`。

## 4. Current System Summary

PersonaMemory builds Persona Agents from conversation sources. A user creates a
workspace, imports conversations, binds source speakers to workspace roles,
classifies roles as `target`, `context`, or `other`, builds a five-domain
PersonaDocument for target roles, previews the active PersonaDocument, and chats
with the target through the DeepAgent orchestrator (implemented on LangChain
`createReactAgent` with tool surface v2 — see `architecture/agent.md`).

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
- Read-only workspace model-call Trace：按 `startedAt` 查看所有 workspace provider attempts，并下钻服务端脱敏的实际 input/output；legacy mixed audit UI 已由 101 clean cutover 取代。
- Auth (email+password sessions) and workspace ownership isolation.

## 5. Current Evidence

- 验收与证据包（历史记录）：`docs/archive/audit/`、`docs/archive/chat-module/report/`、`docs/archive/personaBuild-module/report/`
- Screen-to-contract matrix: `contracts/screen-to-contract-matrix.md`（2026-07-13 current-state authority）
- Per-phase summaries: `docs/{feat,fix,chore,test,eval}/`（各 INDEX.md 索引;旧 task_summary 路径映射见 `docs/chore/081-docs-reorg-v2-mapping.md`）

## 6. Non-Negotiable Boundaries

- Postgres is durable product truth.
- Redis/BullMQ is runtime transport only.
- DeepAgent orchestrates tools; it does not own memory truth (ADR-006/010).
- Workspace model-call Trace is read-only and backed by ADR-022 DB/outbox write truth plus the canonical MinIO snapshot.
- Ordinary Persona Chat does not update long-term memory; only explicit
  import / eligible session precipitation enters the profile-build workflow
  (ADR-003 + Addendum).
- Raw source text is discarded/redacted after successful merge when retention
  policy requires it.
- Persona Agent is a source-grounded product representation, not the real person.
- Reply status is tool-owned and locked before final response (ADR-005/017).

## 7. Known Gaps (recorded 2026-07-06, not yet folded into synthesis docs)

- `frontend.md` 未含 chat E6 会话身份选择 UX 与 Preview decision 列表化（增量，无冲突）。
- `testing/*` 未含 eval-harness、qdrant/RAG 降级链路的测试层。
- `contracts/openapi.yaml` 为路由骨架；运行时真值是 `GET /openapi.json`。
