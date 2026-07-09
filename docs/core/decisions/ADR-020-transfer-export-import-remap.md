# ADR-020: Transfer 导出格式与导入重映射语义

Status: Accepted；amended 2026-07-07：实现层裁决 Q1–Q10 + "现有 outbox 嵌入链"事实修正（见 Addendum）
Owner: Architecture maintainers
Last Updated: 2026-07-07
Applies To: Transfer（人物记忆导出/导入）模块
Depends On: ADR-002, ADR-004, ADR-016, ADR-018, ADR-019, `docs/core/product/PRD_transfer_v1.md`
Blocks: Transfer 模块实现；未来 PersonaDocument schema 变更的兼容性声明
Decision State: Accepted

## Title

人物记忆以 head-快照-only 文件转导；导入端全量 id 重映射、context 角色自动落地、provenance 升格；schema 版本严格拒绝。

## Context

用户需要把工作区/单人物的记忆带出系统，并在新建或已有工作区中恢复为可参与 RoleBinding、可继续构建、可聊天的人物。设计压力来自五个既有事实：

1. PersonaDocument 是 commit-pinned 快照（ADR-004），commit 链 per-(workspace, target_role) 追加且 `commit_number` / hash 均为工作区相对值——历史不可裸搬。
2. v12 关系域以 `counterpartRoleId`（工作区相对外键）为键（ADR-019）；chat 会话表对该列有 DB 级 FK。悬空引用不会在导入时报错，而是在 Preview 断名、roleplay 创建（`COUNTERPART_ROLE_NOT_FOUND`）、profile blocks 注入裸 id、后续构建记忆分裂四处延迟爆炸。
3. evidence id 采用 `src{N}:{sourceMessageId}` 源限定格式，指向的 canonical messages 不随记忆导出——目标工作区必然无法解析。
4. `profileClass` 目前创建后不可变（update 路径仅 displayName/note，无 reclassify 接口）。若导入人物 A 时其 counterpart B 自动落为 context，日后再导入 B 为 target，没有升格通道就会同名阻断→强制改名→同一真实人物永久分裂为 context-B（被 A 的关系记忆引用）与 target-B'（拥有 B 的记忆）。
5. PersonaDocument hash 排除易变时间戳、依赖确定性排序（ADR-019）；向量不进 document hash（ADR-018 Addendum）——快照级完整性校验零成本可得。

## Decision

1. **导出深度 = head 快照 only**。导出单元为角色目录 + 各角色 active PersonaDocument；不含 commit 历史、evidence 索引、源文档、chat/traces、profile blocks、向量（后两者确定性重建）。evidence id 原样保留为不可验证 provenance。
2. **单 JSON 文件格式**：顶层 `formatVersion` + `personaSchemaVersion` + `kind(workspace|person)` + manifest（逐文档 `document_hash`，导入重算比对；先例 ADR-016 数据集 manifest）+ 角色目录 + 文档载荷。
3. **id 全量重映射**：所有 id 视为不透明文本，导入端为角色/文档/commit 生成新 id 并整体重写文档内引用。
4. **counterpart 自动落地**：单人物导入时按包内角色目录为被引用 counterpart 自动创建 context 角色；同名已有角色时给出建议绑定（用户确认）。
5. **provenance 与升格**：导出包每角色携带粘性 `origin = {workspaceId, roleId}`（再导出沿用最早值）；导入时创建的角色持久化 origin。后续导入 origin 命中已有 context 角色 → 默认建议升格：`profileClass` context→target，同 roleId 上以新 trigger `memory_import` 开链写 commit #1（`source_manifest_hash` = 导出包 manifest hash）。命中已有 target → merge 场景，类型化阻断 `person_already_exists`。**本 ADR 解除 profileClass 不可变约束，但仅开放 context→target 单方向、仅 Transfer 导入触发**；target→context/other 及任意手工重分类仍然禁止。
6. **导入人物为一等公民**：可继续 build（`conversation_profile_merge` 在 `memory_import` 之上追加）、chat、restore、再导出。
7. **schema 严格拒绝**：`personaSchemaVersion` 不匹配即 `schema_version_mismatch` 拒绝，不做迁移链。改变此策略需新 ADR。
8. **执行模型**：导出同步；导入同步写核心（角色/commit/文档/head/blocks），qdrant 嵌入经 queue_outbox/worker 异步回填。
9. **隐私姿态**：明文 + 导出确认警示；导入侧 zod 严格校验 + 大小上限 + 类型化错误信封；提示注入面与源导入同级。

## Consequences

**变容易**：跨部署/跨工作区搬运人物零证据依赖；导入即刻可绑可聊；升格路径消除重复人物；完整性校验复用既有 hash 语义。

**变难/需审计**：
- profileClass 不再全局不可变——依赖类别不变性的路径需在实现时审计（至少：speaker binding 的 `expectedClass` 校验、Roles UI 的分类展示、`normalizeBindingAction` 的 class 映射、persona agent 卡片 eligibility 缓存假设）。
- commit trigger 枚举扩展为双值，所有按 trigger 过滤/断言的读模型与测试需检查。
- `workspace_roles` 需新增 origin provenance 字段（迁移 + 契约宽度门）。

**被禁止**：向已有 target 的链 merge 导入记忆；升格以外的任何重分类；导入产生 source/canonical/evidence 数据。

**被推迟**：schema 迁移链；counterpart 逐个映射向导；加密包。

**接受的代价**：schema 升级后旧导出包作废（对用户可见的限制条款）；导入人物的记忆条目在新工作区不可证据回溯。

## Acceptance Evidence

实现轮需交付（见 PRD §7）：Playwright 三条链路（工作区往返、单人导入+RoleBinding+build+chat、升格接通关系记忆）；Postman 版本化集合覆盖全部类型化错误；hash 失配/版本失配/同名阻断/merge 阻断的契约测试；pnpm typecheck/test/lint。

## Addendum（2026-07-07）：实现层裁决（grill 轮 Q1–Q10）

后端/DB 实现方案逐题裁决结果，实现轮以本 Addendum 为准；详细设计见 `docs/core/architecture/modules/transfer/transfer-backend-design.md`。

### 一处事实修正

Decision 8 中"qdrant 嵌入经**现有** queue_outbox/worker 异步回填"的"现有"与代码现状不符：embedding 今日**不在 outbox 上**——它在 `apps/worker/src/profile-merge-service.ts` 内同步内联调用 `indexCommit()`，`packages/contracts/src/queue.ts` 枚举中无任何 embedding job 类型。"现有"的只有 outbox 骨架（表 + claim/publish 机制）；embedding 队列环节为 Transfer 实现轮**新建**（见裁决 #6）。

### 裁决表

| # | 问题 | 裁决 |
|---|---|---|
| 1 | 单人导入交互形态 | **无状态两阶段**：`import-plan`（只读分析，零落库）+ `import`（携文件全量重验后单事务写入）。零暂存表。升格确认不设独立路由，是 execute 请求体决策字段。plan→execute 间 DB 变化：execute 全量重跑分析，决策集合与冲突集合不匹配 → 409 + 最新 plan 载荷，前端原地重渲染 |
| 2 | 文件传输 | JSON body `fileContent` 字符串字段（对齐源导入 rawText 模式，不引入 multipart）；导入路由级 `bodyLimit` 20MB，超限映射类型化 `file_too_large`；前端读文件时同值预检 |
| 3 | 路由归属 | 四条：`GET /api/workspaces/:workspaceId/transfer/export?roleId?`（单/双场景合一）、`POST /api/workspaces/import`（仅用户守卫，与 `POST /api/workspaces` 同构）、`POST .../transfer/import-plan`、`POST .../transfer/import`。全部注册于 `routes/transfer.ts` |
| 4 | origin 存储 | `workspace_roles` 专列 `origin_workspace_id` / `origin_role_id`（均 NULL 允许）+ 部分索引；**本地原生角色保持 NULL 不回填**，导出时动态兜底 `origin ?? {当前 workspaceId, roleId}`；升格/复用匹配仅在目标工作区内精确匹配 |
| 5 | hash 时序 | manifest 校验（`document_hash_mismatch` 判定点）在 **id 重映射之前**对包内原文执行；重映射后落库 hash 为新值（hash 覆盖 workspaceId/targetRoleId/counterpartRoleId，必然变化，此为正确语义）；勾稽链 = commit `source_manifest` jsonb 存 `{kind:"transfer_import", formatVersion, packageManifestHash, origin, exportedDocumentHash}`。包级 hash = `sha256(stableStringify({formatVersion, personaSchemaVersion, kind, 角色目录, documents:[{roleId, documentHash}] 按 roleId 排序}))`。commit 表零迁移（`source_manifest_hash` 列已存在，`persona_commits_workspace_role_hash_idx` 天然兼容） |
| 6 | embedding 队列 | **只建 Transfer 异步链**：新队列 `persona-embedding` + job `index_persona_embeddings`（payload `{workspaceId, targetRoleId, personaCommitId}`）；导入事务内经 outbox 入队（`insertPendingForTest` 提升为正式事务内 helper）；worker handler 复用 backfill 加载逻辑 + 既有 `indexCommit()`（点 id 确定性保证重试幂等）。profile-merge 内联嵌入**本轮不迁**（接受双触发形态不对称，统一迁移为后续独立任务）。降级：EMBEDDING env 缺失导入照常成功，outbox 退避重试至 failed_final，兜底 = backfill CLI |
| 7 | user_self | 工作区导入原样保留 `identity_kind='user_self'`；单人导入**一律落 `imported`**（无条件），plan 响应带 `wasUserSelf: true` 标记，前端引导改名。单人路径永不触发 user_self 唯一索引冲突 |
| 8 | 升格实现层 | 仓库层专用方法 `upgradeRoleClassToTarget(workspaceId, roleId)`：SQL 谓词 `WHERE profile_class='context'` 锁单方向，影响行数 0 → 类型化错误（兼并发保护）；仅 transfer-service 导入事务内调用；`updateWorkspaceRoleRequestSchema` 与公开 role API **零改动**。事务边界：升格→commit #1→文档→head→blocks→outbox 行同一事务，失败全回滚 |
| 9 | counterpart 契约 | plan 逐 counterpart 给 `resolution: auto_create \| origin_match \| name_conflict`；**origin 命中静默复用免确认**（provenance 强于同名），审阅列表只读展示；`name_conflict` 前端 radio 默认"绑定建议角色"、可改"新建改名"，随「开始导入」一次性提交；execute 要求每个 name_conflict 有显式决策（`bind_existing \| create_renamed`），缺失即错，后端不做隐式补全；`create_renamed` 再撞唯一索引 → `role_name_conflict` 内联报错。改名复用既有重命名表单组件，符合自由文本限 chatting 政策 |
| 10 | 导出形态 | API 返回**纯 JSON 包体**（无 Content-Disposition）；文件化在前端（Blob 落盘），文件名 `{slug}-{YYYYMMDD}.persona-transfer.json`，slug 清洗对齐 `sanitizeFilename` |

连带定稿：`formatVersion = "persona-transfer.v1"`，常量与全部 transfer 契约落 `packages/contracts/src/transfer.ts`；工作区导入 = 每个有文档角色一条 `memory_import` commit + 一行 outbox（共享同一 packageManifestHash）；主人物 execute 决策 `personDecision: {kind:"create", displayName} | {kind:"upgrade", roleId}` 与 counterpart 契约同构；导入成功响应带 `embeddingIndexing: "queued" | "unavailable"` 类型化字段（前端静态渲染不轮询，见前端裁决 #8）。

### 新增接受的代价（并入 Consequences）

- **嵌入 `failed_final` 对用户静默**：UI 只见"预热中"，实际可能永不变热，兜底为运维级 backfill CLI。候补收敛：outbox `failed_final` 归入 Trace issue（`traceIssueCount` 已有口子）。
- **counterpart 同名默认绑定的误绑风险**：默认预选"绑定已有角色"可能把包内人物的关系记忆挂到本地同名但不同人的角色上，且升格路径会延续该错误。缓解 = 行内"同名建议，请确认是否同一人"警示；根治 = v2 逐个映射向导（PRD non-goal #5）。

实现时验证（非决策）：① profile blocks 确定性重建函数需可从 merge 路径外调用（现居 `profile-build-repository.ts`）；② Consequences 所列四处 profileClass 消费点逐一审计。

## Related Sources

- `docs/core/product/PRD_transfer_v1.md`
- `docs/core/architecture/modules/transfer/transfer-backend-design.md`（实现层详细设计，2026-07-07）
- `docs/core/decisions/ADR-019-memory-layout-object-content-map.md`
- `docs/core/decisions/ADR-016-agentic-extraction-kill-criterion-verdict.md`
- `docs/core/architecture/techstack/06-versioning-retention-restore.md`
- `packages/db/src/role-repository.ts`（profileClass 不可变现状）、`packages/contracts/src/source-role.ts`（update schema 现状）
