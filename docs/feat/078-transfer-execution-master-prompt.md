---
type: feat
scope: transfer
layers: [docs]
status: completed
date: 2026-07-07
---

# Transfer 模块实现执行提示词（goal master prompt）

Status: 可执行（2026-07-07 定稿）。本文件整体作为新对话的任务提示词使用。
用法：新对话中让 agent 通读本文件后按 Part 3 顺序执行；所有设计已裁决完毕，执行中不重开设计讨论，遇到文档间矛盾以 Part 2 权威序裁决并在报告中记录。

---

## Part 1 — High-level Goal

实现 **Transfer（人物记忆导出/导入）模块**的完整链路：用户把工作区/单人物的 PersonaDocument head 快照导出为单 JSON 文件，并在新建/已有工作区恢复为可绑定（RoleBinding）、可构建（Profile Build 追加）、可聊天（Persona Chat）、可再导出的一等公民人物。

设计已全部裁决（PRD 决议 #1–#10 + ADR-020 实现层裁决 Q1–Q10 + 前端 9 项 UI 裁决），本任务是**纯实现轮**。核心不变量：

1. **仅 head 快照**：不导 commit 历史/evidence/源文档/chat/traces/blocks/向量；evidence id 原样保留为不可验证 provenance。
2. **无状态两阶段单人导入**：`import-plan`（只读分析）+ `import`（携文件全量重验，单事务写入）；零暂存表。
3. **hash 校验先于 id 重映射**：manifest 比对针对包内原文；落库 hash 是重映射后的新值（正确语义，勾稽链走 commit `source_manifest`）。
4. **升格唯一合法方向** context→target，仅由 Transfer 导入触发，仓库层专用方法实现，公开 role API 零改动。
5. **嵌入异步回填仅建 Transfer 链**（新 `persona-embedding` 队列经 outbox），profile-merge 内联嵌入不迁。
6. **Transfer 与 Source Import 完全独立**：不产生 source/canonical/evidence 数据，不进构建管线。

完成定义（DoD）：Part 4 测试计划全绿 + Part 5 报告交付。

## Part 2 — Reference Docs（按权威序，执行前通读 1–4）

| 序 | 文档 | 读什么 |
|---|---|---|
| 1 | `docs/core/architecture/modules/transfer/transfer-backend-design.md` | **后端实现单一真值**：§0 现状锚点（代码文件:行号）、§1 四条路由、§2 契约全形态（含 §2.5 成功响应）、§3 导入时序与事务、§4 迁移与 home-summary 读模型（§4.1）、§5 嵌入链、§6 实现时验证清单、§7 验收矩阵 |
| 2 | `docs/core/architecture/modules/transfer/transfer-frontend-design-decisions.md` | **前端实现单一真值**：§0 代码侦察、§1 九项裁决（路由/导航/模块卡/Workbench Dialog/隐私门控/下载/Stepper/嵌入状态/counterpart 默认）、§2 推导决策（409 replan、wasUserSelf、20MB 预检等）、§5 实现顺序 |
| 3 | `docs/core/architecture/modules/transfer/CLAUDE.md` | **验收成本约束（必须遵守）**：数据面绑定 `fixtures/chat-acceptance/`、三链成本账（仅链②消耗 LLM）、坏包程序化生成 |
| 4 | `docs/core/decisions/ADR-020-transfer-export-import-remap.md`（含 2026-07-07 Addendum） | 决策依据与裁决表 Q1–Q10；文档矛盾时的最终裁决真值 |
| 5 | `docs/core/product/PRD_transfer_v1.md` | 产品语义、用户故事、决议表、错误码清单、non-goals |
| 6 | 现状代码锚点（backend-design §0 表已列全） | `packages/contracts/src/persona-document.ts` / `core.ts` / `queue.ts` / `source-role.ts`、`packages/db/src/schema.ts` / `role-repository.ts` / `profile-build-repository.ts`、`apps/api/src/zod-route.ts` / `errors.ts` / `routes/*`、`apps/worker/src/persona-embedding-indexer.ts` / `persona-embedding-backfill.ts` / `outbox-repository.ts` |

另遵守仓库根 `CLAUDE.md` 全部政策：External Provider Gate、no-mock 最终链路、自由文本仅限 chatting、模块 README 纪律、Postman 版本化集合纪律。

## Part 3 — Specific Task（按序执行，每刀可独立 typecheck）

**T1 契约层（第一刀，前端无此无挂载点）**
- 新建 `packages/contracts/src/transfer.ts`：`transferFormatVersion = "persona-transfer.v1"`、包 schema（顶层 formatVersion/personaSchemaVersion/kind/manifest/roles/documents，全 strictContractObject）、plan 响应、execute 请求（`personDecision` / `counterpartDecisions`）、两条导入成功响应（含 `embeddingIndexing`）、六个类型化错误码常量。
- `core.ts`：`personaVersionTriggerSchema` 扩为 `["conversation_profile_merge", "memory_import"]`；检查按 trigger 过滤/断言的读模型与测试（`profile-build-repository.ts:3687`、`trace-console-repository.ts:1208`）。
- `queue.ts`：加队列 `persona-embedding` + job `index_persona_embeddings`。
- `source-role.ts`：`workspaceHomeModuleKeySchema` / `workspaceHomeActivityKeySchema` 加 `transferExport` / `transferImport`。

**T2 持久化层**
- 迁移：`workspace_roles` 加 `origin_workspace_id` / `origin_role_id`（NULL 允许）+ 部分索引；本地角色不回填。
- `role-repository.ts`：origin 读写进 role 读模型；新增 `upgradeRoleClassToTarget(workspaceId, roleId)`（SQL 谓词 `WHERE profile_class='context'`，影响行数 0 抛类型化错误）。
- 验证 profile blocks 确定性重建函数可从 merge 路径外调用（现居 `profile-build-repository.ts`）；耦合则抽出共享。

**T3 后端服务与路由（`apps/api/src/routes/transfer.ts` + `transfer-service.ts`）**
- 四条路由（守卫、bodyLimit 20MB→`file_too_large`、`registerZodRoute`、OpenAPI 自动注册）：export（纯 JSON 包体）、workspace import（仅用户守卫）、person import-plan（只读）、person import（execute）。
- 导入时序严格按 backend-design §3.1：parse/zod → 版本比对 → 原文 hash 比对 → id 重映射（仅 workspaceId/targetRoleId/counterpartRoleId；sourceDocumentIds 与 evidence id 原样保留）→ 单事务写入（§3.2 顺序，含 outbox 行）。
- execute 全量重跑分析；决策集合不匹配 → 409 + 最新 plan 载荷。
- user_self：workspace 导入保留、person 导入一律 `imported` + plan 带 `wasUserSelf`。
- home-summary 读模型两段查询（§4.1）。
- Next 同源 proxy 路由对齐既有模式。

**T4 Worker 嵌入链**
- `outbox-repository.ts`：`insertPendingForTest` 提升为正式事务内 helper（改名 `enqueueInTransaction` 类）。
- 新 handler：按 commitId 从 DB 加载文档（复用 backfill 加载逻辑）→ 既有 `indexCommit()`；EMBEDDING env 缺失降级不阻断导入。

**T5 前端（frontend-decisions §5 顺序）**
- AppShell/read-model 双导航项 + 模块卡 → Export 页（隐私 Checkbox Dialog + blob 下载、前端算文件名）→ Import 页（3 步 Stepper：文件级错误留步 1、409 replan 步 2 原地重渲染、wasUserSelf Alert、counterpart radio 默认绑定、20MB 预检）→ Workbench 两步导入 Dialog。

**T6 审计与收尾**
- profileClass 消费点四处审计（binding `expectedClass` / Roles UI / `normalizeBindingAction` / agent 卡片 eligibility——确认均读实时 class）。
- 受改模块 README 更新（`apps/api`、`apps/worker`、`apps/web`、`packages/contracts`、`packages/db`）。

## Part 4 — Test Plan（成本约束见 `CLAUDE.md`，违反即验收无效）

1. **静态门**：`pnpm typecheck` / `pnpm test` / `pnpm lint` / `git diff --check`；实现文件 `rg 'TODO|FIXME|stub|placeholder|mock|fake|dummy'` 并解释允许的测试边界 mock。
2. **契约测试（零 provider）**：坏包由好包程序化篡改生成——hash 失配、版本失配、kind 错位、同名阻断、merge 阻断、409 replan、`file_too_large`、升格并发行数 0。
3. **Postman（零 provider）**：复制 `docs/logs/postman/root.json` → `docs/logs/postman/version/{YYYYMMDDHHmm}-transfer.json`，4 条路由成功路径 + 六种错误信封，变量泛化零密钥。
4. **Provider Gate**：链②执行前最小请求验 `TEXT_*`；嵌入断言涉及时验 `EMBEDDING_*` + `QDRANT_URL`。缺失/不健康 → 暂停并向用户求助，不得 mock。
5. **Playwright 三链（①③零 LLM 先跑，②最后）**：
   - ① 导出验收工作区 → 导入为新工作区 → 角色注册表/快照/origin 结构比对；
   - ② 导出「博士」→ 导入另一工作区 → 源导入（同一 `1607-chapter1`）+ `bind_existing` → build 追加（1 次构建）→ chat 冒烟（≤2 轮）；
   - ③ 导入「博士」→ 少女自动落 context → 导入少女包 → 升格 → 关系记忆同 roleId 接通（Preview 断名恢复，不跑 chat）。
   - 嵌入断言只验 `embeddingIndexing` 静态值 + outbox 行存在，不轮询预热。
6. **自由文本合规复核**：确认新增文本输入仅"人物重命名/工作区命名"两处且复用具名表单组件；否则按根 CLAUDE.md 测试政策记录 `docs/logs/logs.md` 或修复。

## Part 5 — Report Structure（最终报告按此组织）

1. **交付摘要**：T1–T6 各刀完成状态；未完成项及原因。
2. **变更清单**：新增/修改文件分层列出（contracts / db+迁移 / api / worker / web / 测试 / Postman），关键文件附一句话说明。
3. **测试证据**：Part 4 六项逐项结果——命令输出摘要、Postman 集合路径、Playwright 三链通过截图/trace 路径、坏包契约测试用例数；任何失败/跳过如实标注原因与影响面。
4. **审计结果**：profileClass 四消费点逐点结论（实时读取确认/发现的缓存假设及处理）；trigger 双值化对既有读模型/测试的影响清单。
5. **偏差与遗留**：与设计文档的任何偏差（含被迫的实现调整）逐条列出并给理由；遗留 TODO 与建议后续切片（如 409 replan 载荷字段定稿、`failed_final` 归入 Trace issue、统一嵌入入队）。
6. **文档同步**：受改模块 README 更新确认；若实现中推翻任何已裁决项 → 停止并升级给用户，不得自行改 ADR。
