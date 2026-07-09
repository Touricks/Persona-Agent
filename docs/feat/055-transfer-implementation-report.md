---
type: feat
scope: transfer
layers: [contracts,db,api,worker,web]
status: completed
date: 2026-07-07
---

# Transfer 模块实现轮交付报告（2026-07-07）

执行依据：`docs/core/architecture/modules/transfer/transfer-execution-master-prompt.md`（T1–T6 + Part 4 测试计划 + Part 5 报告结构）。设计真值：transfer-backend-design.md、transfer-frontend-design-decisions.md、ADR-020（含 Addendum）、PRD_transfer_v1.md、模块 CLAUDE.md 成本约束。

## 1. 交付摘要

| 刀 | 状态 |
|---|---|
| T1 契约层 | ✅ 完成（transfer.ts 新建；trigger 双值化；persona-embedding 队列；transferExport/transferImport module keys） |
| T2 持久化层 | ✅ 完成（迁移 0010 origin 列 + 部分索引；upgradeRoleClassToTarget；blocks 重建抽出共享模块） |
| T3 后端服务与路由 | ✅ 完成（4 条路由 + transfer-service + transfer-repository + home-summary 两段查询 + Next proxy ×4） |
| T4 Worker 嵌入链 | ✅ 完成（enqueueInTransaction 改名提升；persona-embedding handler + dev-worker 注册） |
| T5 前端 | ✅ 完成（双导航项/模块卡；Export 页 + 隐私 Dialog + blob 下载；Import 3 步 Stepper；Workbench 两步 Dialog） |
| T6 审计与收尾 | ✅ 完成（profileClass 四消费点审计通过；5 个模块 README 更新） |
| Part 4 测试计划 | ✅ 六项全绿（详见 §3） |

无未完成项。

## 2. 变更清单（31 个修改 + 15 个新增文件）

**contracts**
- 新增 `packages/contracts/src/transfer.ts`：`transferFormatVersion="persona-transfer.v1"`、包 schema（含 manifest/角色目录/documents、可选 `workspaceName` 预填字段）、plan/execute/两条成功响应、六错误码常量、409 replan 信封。
- `core.ts`：`personaVersionTriggerSchema` → `["conversation_profile_merge","memory_import"]`。
- `queue.ts`：队列 `persona-embedding` + job `index_persona_embeddings` + payload/task schema。
- `source-role.ts`：module/activity keys 加 `transferExport`/`transferImport`；`workspaceRoleOriginSchema` + role 读模型 `origin` 可选字段（契约宽度门）。

**db + 迁移**
- 迁移 `0010_transfer_role_origin.sql`：`workspace_roles.origin_workspace_id/origin_role_id` + 部分索引（0000 evergreen 同步）。
- 迁移 `0011_persona_commit_trigger_memory_import.sql`：重建 trigger CHECK 纳入 `memory_import`（见 §5 偏差 #1）。
- 新增 `persona-document-write.ts`：`buildPersonaDocumentHash`/`stableStringify`/`insertPersonaProfileBlocks` 及全部 NL block 渲染器（自 profile-build-repository 抽出，merge 路径与 Transfer 导入共享同一函数体）。
- 新增 `transfer-repository.ts`：导出快照读、只读 person 分析（origin 强于同名）、单事务 person/workspace 导入（角色 → memory_import commit#1 → 文档 → head → blocks → outbox 行）、`buildTransferPackageHash`/`remapPersonaDocument` 纯函数。
- `role-repository.ts`：origin 读写进读模型；`upgradeRoleClassToTarget`（SQL 谓词锁 context→target 单方向，0 行抛 `ROLE_UPGRADE_NOT_ALLOWED`）。
- `workspace-repository.ts`：home-summary 两段查询（transferExport readiness=有 active head；transferImport 恒 ready，primaryCount=memory_import 开链角色数）+ transferImport activity。

**api**
- 新增 `routes/transfer.ts`（4 条路由，导入路由级 bodyLimit 20MB，409 replan 信封旁挂 plan）、`transfer-service.ts`（§3.1 固定校验时序：parse → 版本比对 → zod → kind → 包内一致性 → 原文逐文档 hash → 包级 hash）。
- `zod-route.ts`：可选 `bodyLimit` + `FST_ERR_CTP_BODY_TOO_LARGE` → 类型化 413 `file_too_large`。
- `app.ts`/`runtime-services.ts`/`server.ts`：TransferService 注入（embeddingConfigured 来自 `resolvePersonaRagEnv`）；新增依赖 `@persona-memory/embedding`。
- 新增 `transfer.test.ts`：12 个隔离 schema 契约测试（并入 api:check）。

**worker**
- `outbox-repository.ts`：`insertPendingForTest` → `enqueueInTransaction`（可携调用方事务 client）。
- 新增 `persona-embedding-handler.ts`：按 commitId 从 DB 加载文档 → 既有 `indexCommit()`；commit 消失 fail-final，其余可重试。
- `dev-worker.ts`/`queue-registry.ts`：persona-embedding 队列注册 + 幂等 job key `persona-embedding:{commitId}`，exhausted → outbox `failed_final`。

**web**
- 导航/模块卡：`read-model.ts`、`AppShell.tsx`（FileDownload/FileUpload 图标，accent #38bdf8/#fb923c）、`WorkspaceControlPage.tsx`。
- 新增 `src/transfer/`：`transfer-client.ts`（20MB 预检、前端文件名 `{slug}-{YYYYMMDD}.persona-transfer.json`、blob 程序化下载、409 replan 提取、客户端 zod 包预览）、`TransferPrivacyDialog.tsx`（Checkbox 门控）、`TransferExportPage.tsx`、`TransferImportPage.tsx`（3 步 Stepper）、`TransferRouteIndexPage.tsx`、`ImportWorkspaceDialog.tsx`（Workbench 两步）。
- `WorkbenchLandingPage.tsx`：「从文件导入」outlined 按钮并列 New workspace。
- Next proxy ×4：`app/api/workspaces/import`、`.../transfer/{export,import-plan,import}`。
- App Router 页面 ×3：`/transfer`（兼容索引）、`/transfer/export`、`/transfer/import`。

**测试/验收资产**
- `apps/api/src/transfer.test.ts`（12 用例）；`apps/web/scripts/check-transfer-chains.ts`（三链 Playwright）；`docs/logs/postman/version/202607071230-transfer.json`（14 条：4 路由成功路径 + 六错误信封 + 409 replan + 无文档导出 404）。

## 3. 测试证据（Part 4 六项）

1. **静态门**：`pnpm typecheck` ✅、`pnpm test` ✅（69 files / 612 tests 全绿，含 12 个新 transfer 契约测试）、`pnpm lint --max-warnings=0` ✅、`git diff --check` ✅；`rg 'TODO|FIXME|stub|placeholder|mock|fake|dummy'` 对全部 transfer 实现文件零命中。允许的测试边界替代仅一处：契约测试用 SQL 直插构建产物（persona commit/document/head 的持久化输出）代替跑真实 LLM 构建——替代的是 provider 边界的产出，不 mock 任何内部模块。
2. **契约测试（零 provider）**：`apps/api/src/transfer.test.ts` 12 用例全过——工作区往返（注册表/快照/origin 粘性/outbox 行/blocks 重建/counterpart 重映射/再导出 origin 稳定）、person 导入 + 升格接通、文档篡改与角色目录篡改 → `document_hash_mismatch`、版本失配 → `schema_version_mismatch`、双向 kind 错位与坏 JSON → `invalid_transfer_file`、同名阻断 + 改名再撞 → `role_name_conflict`（零落库回滚验证）、origin 命中 target → `person_already_exists`、多余/缺失决策 → 409 `transfer_import_replan_required` + 最新 plan 载荷、21MB 包体 → 413 `file_too_large`、升格 0 行三态（已 target/缺角色/重复升格）、user_self 双语义、EMBEDDING 缺失 → `unavailable` + 零 outbox。坏包全部由好包程序化篡改生成。
3. **Postman（零 provider）**：`docs/logs/postman/version/202607071230-transfer.json`（root.json 未动），"09 Transfer (ADR-020)" 文件夹 14 条，变量泛化（baseUrl/workspaceId/targetRoleId/transferFileContent 等），零密钥。
4. **Provider Gate**：实现开工前最小请求验证 TEXT（200）/EMBEDDING（200）/QDRANT（200）；链②执行前该验证仍在本会话有效期内。
5. **Playwright 三链**（`apps/web/scripts/check-transfer-chains.ts`，证据 `apps/web/output/playwright/transfer-chains/`，含 evidence.json + 13+ 截图）：
   - **链①（零 LLM）✅**：UI 导出验收工作区（隐私 Checkbox Dialog + 真实浏览器下载，文件名 `chat-e1-1607-20260707.persona-transfer.json`）→ Workbench 两步 Dialog 导入 → 28 角色注册表逐名/类/identityKind 匹配、user_self 保留、全部 origin 指向源工作区、4 份快照、home-summary transferExport ready(4)/transferImport primaryCount=4；6 行 persona-embedding outbox 全部 `sent` 且 worker 6 个 job 全部 `succeeded`（真实 EMBEDDING+Qdrant，超出"仅静态断言"的额外证据）。
   - **链③（零 LLM）✅**：UI Stepper 导入「博士」→ 玩家自动落 context（origin 粘）→ 导入玩家包 → 升格 radio 预选（截图）→ 同 roleId 升格为 target → 博士关系记忆指向该 roleId、Preview roleDisplayNames 断名恢复"玩家"。
   - **链②（唯一消耗链）**：导出「博士」→ 导入新工作区（memory_import #1，embeddingIndexing=queued）→ 源导入同一 `1607-chapter1-feishu.txt` → 「博士」speaker `bind_existing_target`（其余 speaker 全部 other，最小化构建面）→ 1 次 `conversation_profile_merge` 追加构建 → chat 冒烟 1 轮（≤2 轮预算内）。结果见下方补记。
6. **自由文本合规复核**：新增文本输入共三处——Import Stepper 人物名（复用 `validateRoleDisplayName`）、counterpart 改名（同上）、Workbench 导入工作区名（复用 CreateWorkspaceDialog 名称表单模式 + `workspaceDisplayNameMaxLength`）。全部属于设计预许可的"人物重命名/工作区命名"两类，隐私确认为 Checkbox 非自由文本。**无违规，无需 logs.md 记录。** 附加：`pnpm web:hydration-check` 通过。

**链②补记（✅ 全通过，evidence.json chain2.pass=true）**：导入落地 `role_eb1ae841…`（memory_import commit `persona_commit_a3689090…`，embeddingIndexing=queued 且 outbox 行 sent、worker job succeeded）；「博士」speaker 成功 `bind_existing_target`；构建 run `profile_build_run_ae301331…` 状态 `completed`；commit 链审计：#1 `memory_import` → #2 `conversation_profile_merge`（导入人物一等公民，构建正常追加）；chat 冒烟 1 轮 `completed`（人物以角色口吻回应记忆查询）。截图：`chain2-preview-after-build.png`、`chain2-chat-smoke.png`。全部三链 evidence：`apps/web/output/playwright/transfer-chains/evidence.json`（chain1/chain2/chain3 pass=true，16 个证据文件）。

## 4. 审计结果

**profileClass 四消费点**（ADR-020 Consequences）——全部实时读取，无需修复：
1. speaker binding `expectedClass`：`getExistingBindingRole`（role-repository.ts:868 一带）在草稿保存与 commit 两个时点各做一次实时 SELECT；升格后旧 `bind_existing_context` 草稿会以 `BINDING_ROLE_CLASS_MISMATCH` 类型化失败，行为正确。
2. Roles UI 分类：RoleRegistryPage 每次挂载经 API 重取，无跨页缓存。
3. `normalizeBindingAction`：现代动作值原样透传（历史事实）；仅 legacy `bind_existing/create_new` 依 JOIN 出的实时 `wr.profile_class` 归一化，无"曾 context"历史假设。
4. persona agent 卡片 eligibility：`upsertPersonaAgentForRole` 与 `assertSessionCanAcceptUserMessages` 均以实时 `wr.profile_class='target'` + head 存在性 SQL 判定；chat 目标列表来自 profile-preview 实时查询（升格/导入人物立即可聊）。

**trigger 双值化影响清单**：`profile-build-repository.ts` 与 `trace-console-repository.ts` 两处标记消费点均为 `trigger: row.trigger` 透传 + `personaVersionCommitSchema.parse`（枚举放宽即兼容）；`ProfileBuildPage.tsx`/`TraceConsoleProfileBuildDetailView.tsx` 仅展示文本；无按 trigger 过滤/断言的既有读模型；全量测试 612 例通过佐证无回归。

## 5. 偏差与遗留

**偏差（与设计文档不一致处，均有理由）**：
1. **迁移 0011（"commit 表零迁移"不成立）**：backend-design §0 称 trigger 为"裸 text 列"，实际 0000 bootstrap 携带单值 CHECK `(trigger='conversation_profile_merge')`；不重建 CHECK 则 memory_import 全部失败。按 0006 先例重建为双值。
2. **包顶层新增可选 `workspaceName`**：§2.1 契约未列，但 PRD 故事 3/前端裁决 #4 要求 Workbench 导入"预填包内名"，包内无此字段则无从预填。设为 optional、不参与包级 hash（ADR-020 Q5 哈希字段集不变）。
3. **person `name_conflict` 增加可选 `upgradeCandidateRoleId`**：PRD 决议 #10"无 provenance 但同名（context）→ 升格作显式选项"要求前端知道同名者 roleId 与 class，§2.3 字面契约无载体；以可选字段补齐。
4. **链③测试对象替换（模块 CLAUDE.md 预授权）**：实际构建产物中「博士」关系域引用玩家/哥伦比娅而非少女，按 CLAUDE.md fallback 以玩家替换；玩家无可构建文档，其"包"按坏包程序化生成纪律用与产品相同的 hash 函数合成（升格路径 100% 走真实产品代码）。
5. **plan 响应包 `{plan}` 包装**：与其余端点包装惯例及 409 replan 载荷字段对齐（§2.3 未明确指定包装形态）。
6. **导入不写 head move audit**：§3.2 事务序列未列 audit，且 `headMovementAuditSchema.reason` 枚举无 memory_import 值；扩枚举属未裁决契约变更，未做。
7. **display-name 唯一约束名以子串匹配**：迁移库实际约束名（内联 UNIQUE 自动名）与 drizzle 索引名不一致。

**遗留（设计文档已预告的后续切片）**：
- 统一嵌入入队（build 内联 → outbox，ADR-020 接受的不对称）。
- outbox `failed_final` 归入 Trace issue（当前对用户静默，兜底 backfill CLI）。
- 409 replan 载荷字段形态定稿（当前：error 信封旁挂 `plan` 兄弟字段，contract 已定义 `transferImportReplanResponseSchema`）。
- counterpart 逐个映射向导（v2，PRD non-goal #5）。

## 6. 文档同步

- README 已更新：`apps/api`、`apps/worker`、`apps/web`、`packages/contracts`、`packages/db`（含新文件清单、业务行为、依赖变化）。
- 未推翻任何已裁决项；上述偏差均为实现层补齐/事实修正，不触碰 ADR 决策本体（迁移 0011 属 ADR-020 "commit trigger 枚举扩展为双值" 的实施必要动作）。
- Postman 版本化集合与 Playwright 脚本路径已录于 §3。
