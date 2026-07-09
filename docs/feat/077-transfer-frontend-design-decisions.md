---
type: feat
scope: transfer
layers: [docs]
status: completed
date: 2026-07-07
---

# Transfer 模块前端实现方案 —— UI/Layout 裁决记录

Status: Approved（2026-07-07 逐项裁决完成，未实现）
Date: 2026-07-07
Owner: transfer-module maintainers
Sources: `docs/core/product/PRD_transfer_v1.md`（决议 #1–#10）、`docs/core/decisions/ADR-020-transfer-export-import-remap.md`、现有前端代码侦察（AppShell / shell read-model / WorkspaceControlPage / WorkbenchLandingPage / RoleRegistryPage / ImportConversationPage）

---

## §0 代码侦察结论（裁决前置事实）

- 导航接入是机械模式：`ShellRouteKey` + `workspaceRouteDescriptors` 在 `apps/web/src/shell/read-model.ts`，图标/accent 映射在 `apps/web/src/shell/AppShell.tsx` 的 `routeIcons`/`routeAccents`。
- 模块卡需要契约变更：`workspaceHomeModuleKeySchema` 是 strict `z.enum`（`packages/contracts/src/source-role.ts:93`），加 key 连动 home-summary 读模型（后端）、shell read-model、`WorkspaceControlPage` 的 `moduleVisuals`。
- 可复用组件：`CreateWorkspaceDialog`（Workbench）、`RoleEditDialog` + `validateRoleDisplayName`（Roles，含 `RoleRegistryPage.tsx` 的 RegisteredNameField 模式）、源导入的拖拽/文件上传面（`ImportConversationPage.tsx`）。
- 现有 UI 惯例：每阶段单页 + 多步交互走 MUI Dialog；导航项英文标签、页面正文中英混排（Chat 页为中文正文先例）。
- **PRD 决议 #9 的"现有 queue_outbox/worker"现状不成立**：embedding 目前在 `profile-merge-service.ts` 内联同步调 `indexCommit()`（失败非致命）；`contracts/queue.ts` 无 embedding 队列/job 条目；outbox 只有骨架，入队方法为 `insertPendingForTest`。"现有机制"需补一环（见 §3）。

## §1 已裁决决策（2026-07-07，逐项用户批准）

| # | 决策 | 结果 |
|---|---|---|
| 1 | 页面结构 | 子路由 `/workspaces/:workspaceId/transfer/export` 与 `/transfer/import`（仿 profile/build + profile/preview 拆分先例），不做单页双区块、不做 Tabs |
| 2 | 导航结构 | 侧边栏两个独立项「Transfer Export」「Transfer Import」，各自独立 status（export: ready 条件 = 至少一角色有 active PersonaDocument；import: 恒 ready）；contracts 新增 module key `transferExport`/`transferImport`；`/transfer` 无正式索引页（做 `ProfileRouteIndexPage` 式轻量兼容跳转） |
| 3 | Workspace Home | 两张模块卡随 module key 由 `summary.modules` 机械生成，不特判；export 卡 `primaryCount` = 可导出人物数（有 active PersonaDocument 的角色数），import 卡 `primaryCount` = 已导入人物数（`memory_import` 开链的角色数） |
| 4 | Workbench 入口 | 「从文件导入」outlined 次级按钮与「新建工作区」并列；两步 Dialog：① 上传 + 客户端 zod 预校验 + 包摘要（角色数/快照数/schema 版本）→ ② 复用 CreateWorkspaceDialog 名称表单、预填包内名 → 创建并恢复 → `router.push` 进新工作区。不新增 catalog 路由 |
| 5 | 隐私确认 | Checkbox 门控确认按钮：警示文案（明文 JSON、含 perceivedCounterpartView、schema 版本绑定不承诺跨版本可用，决议 #6/#7）+ Checkbox「我了解并自行保管」，勾选后才启用「确认导出」；同一 Dialog 组件服务 workspace/person 两种 kind（文案参数化）。排除「输入确认短语」类方案（违反自由文本政策） |
| 6 | 下载机制 | fetch → blob → 程序化下载（非 `<a href>` 直链 Next proxy——直链在类型化错误时会把 JSON 错误体当页面打开）；~~文件名取 `Content-Disposition`~~ **（2026-07-07 修正，对齐 ADR-020 Addendum #10）**：API 返回纯 JSON 包体、无 `Content-Disposition`，文件名由**前端本地计算** `{slug}-{YYYYMMDD}.persona-transfer.json`——slug 取包内工作区名/人物 displayName，清洗规则对齐 `sanitizeFilename` 的前端等价实现，日期取浏览器本地日期 |
| 7 | 单人导入形态 | MUI Stepper 向导，**3 步**「上传与校验 → 落地裁决 → 完成」：选文件后自动校验，文件级错误（`schema_version_mismatch` / `invalid_transfer_file` / `document_hash_mismatch` / `file_too_large`）留步 1 就地展示错误信封 + 重选文件；`person_already_exists` 阻断在步 2 用 StepLabel error 态 +「换文件」回退；`role_name_conflict` 在步 2 重命名输入上内联报错 |
| 8 | 嵌入状态呈现 | 导入 API 响应带类型化字段 `embeddingIndexing: "queued" \| "unavailable"`（API 在事务提交时已知是否插入 outbox 行，零额外成本）；结果步**静态渲染**、不轮询、不新增状态读接口。`queued` →「记忆检索预热中，短时间内召回可能不完整」；`unavailable` →「本部署未配置检索索引，人物可聊但无记忆召回」 |
| 9 | counterpart 同名默认 | 审阅列表每行小 radio、随「开始导入」一次性提交；同名命中时**默认预选「绑定已有角色」**（依 PRD 决议 #3「建议绑定」字面语义），用户可改回「新建 context」；绑定行保留「同名建议，请确认是否同一人」警示措辞 |

## §2 推导决策（从 PRD/现有代码直接推导，未单独裁决，异议可推翻）

- **Export 页布局**：顶部「导出整个工作区」卡片 + 下方可导出人物列表（有 active PersonaDocument 的角色，含 user_self），每行「导出此人」按钮；两个入口共用 §1#5 的隐私 Dialog。
- **裁决步命名字段**：始终显示、预填包内 displayName、可编辑，复用 `validateRoleDisplayName`；与已有角色撞名时内联报错并禁用提交——同时覆盖决议 #2「强制重命名」的两种读法（仅冲突时必改 vs 始终确认）。
- **升格分支**：provenance 命中已有 context → radio 预选「升格」（PRD 明文默认，同 roleId 开 `memory_import` 链）；命中已有 target →步 2 整体 error 态（`person_already_exists`）+ 换文件回退；无 provenance 但同名 → 升格作显式选项不预选；两者皆无 → 重命名落地。
- **kind 错位**：person 导入页收到 workspace 包（或反之）→ `invalid_transfer_file` 类错误信封 + 指路正确入口的链接（Workbench 导入 Dialog / Transfer Import 页）。
- **409 replan 原地刷新（2026-07-07 补，接住后端 §2.4 契约）**：execute 返回 409 + 最新 plan 载荷时（plan→execute 间 DB 变化导致冲突集合与决策集合不匹配），Stepper **留在步 2 原地重渲染**审阅列表：以新 plan 覆盖旧分析、尽量保留用户已做且仍有效的 radio/命名选择、对新出现冲突行加「情况已变化，请补充决策」提示；不回退步 1、不要求重选文件（文件内容未变，重验用同一 `fileContent`）。
- **wasUserSelf 提示（2026-07-07 补，接住后端 plan 契约）**：plan 响应 `person.wasUserSelf === true` 时，步 2 命名字段上方显示 info Alert「此人物是原工作区导出者本人（user_self），导入后作为普通人物落地」，并引导确认/修改名称；`identity_kind` 一律落 `imported` 由后端保证，前端不提供保留 user_self 的选项。
- **20MB 客户端预检（2026-07-07 补，与后端路由级 bodyLimit 同值）**：步 1 选文件与 Workbench Dialog 上传时，`file.size > 20 * 1024 * 1024` 直接本地报 `file_too_large` 同款文案，不发请求；服务端上限仍是权威判定。
- **文案语言**：导航项英文「Transfer Export / Transfer Import」（与 Import/Roles/Trace 一致），页面正文中文（Chat 页先例）；模块统一称「Transfer / 迁移」，与源导入「Source Import / 源导入」不混用（PRD §0）。
- **图标/accent**：`FileDownloadOutlined` / `FileUploadOutlined`；accent 取未占用色（建议 export `#38bdf8`、import `#fb923c`），进 `AppShell.tsx` 两张映射表。
- **Chat / Profile Preview / Roles 零改动**：profile blocks 同步确定性重建，导入完成即完整；导入人物立即出现在 Chat 联系人列表，聊天页不标注冷召回（提示已在导入出口给过）。

## §3 配套后端裁决：Transfer 专属异步嵌入链（2026-07-07 用户方案）

必做半（Transfer 依赖）：

- `contracts/queue.ts` 新增队列 `persona-embedding` + job `index_persona_embeddings`，payload `{workspaceId, targetRoleId, personaCommitId}`。
- 导入事务内插 outbox 行（核心写 + 入队同事务，杜绝"导入成功但嵌入任务丢失"）；`insertPendingForTest` 提升为正式事务内入队 helper（改名如 `enqueueInTransaction`，其注释本就预留此用途）。
- worker 新 handler：按 commitId 从 DB 加载文档（复用 `persona-embedding-backfill.ts` 加载逻辑）→ 调既有 `indexCommit()`；点 id 确定性保证重试幂等。
- 降级语义：embedding env 缺失时导入照常成功（indexer 本就 optional 注入），outbox 任务按既有 30s 退避重试直至 `failed_final`；`failed_final` 兜底 = 既有 backfill CLI。

明确不做半：profile-merge 的内联嵌入本切片**不迁**（在 merge worker 进程内不阻塞 API；迁移动已验证的 build 链路时序；两路径共用同一 `indexCommit()` 无逻辑重复）。统一入队留作后续独立小任务。

## §4 已知代价与后果（诚实记录）

1. **嵌入触发双形态**：build = 内联同步、import = outbox 异步；trace/排查时需记住此不对称。候补收敛项：统一入队（独立切片）。
2. **`failed_final` 对用户静默**：用户看到「预热中」，实际可能"永远不会热"，唯一兜底是 backfill CLI（运维级）。候补：outbox `failed_final` 归入 Trace issue（`traceIssueCount` 已有口子）。建议写进 ADR-020 consequences。
3. **counterpart 同名默认绑定**：撞名误绑（把包内人物关系记忆挂到本地同名角色）的风险由默认值承担，且升格路径会延续该错误；缓解 = 行内警示文案 + v2 逐个映射向导（PRD non-goal #5）。建议写进 ADR-020 consequences。
4. **导航从 7 项变 9 项**：侧边栏变长，为独立 readiness 语义付出的代价。

## §5 实现顺序提示

1. **第一刀：契约层**——`workspaceHomeModuleKeySchema` / `workspaceHomeActivityKeySchema` 加 `transferExport`/`transferImport`（连动 home-summary 读模型、shell read-model、`moduleVisuals`），加 `contracts/queue.ts` 嵌入队列条目与 Transfer 类型化错误码信封（PRD §3 六种）。前端页面在此之前没有挂载点。
2. 后端：export/import Fastify 路由 + Next proxy + outbox 入队 helper + worker handler（§3）。
3. 前端：AppShell/read-model 导航 → Export 页（含隐私 Dialog + blob 下载）→ Import 页（Stepper）→ Workbench 两步 Dialog。
4. 验证面（PRD §7）：Postman 版本化 collection（全成功路径 + 六种错误信封）、Playwright 三条流（工作区往返 / 单人导入 + RoleBinding + build + chat / 升格接通）、自由文本合规复核（仅"人物重命名/工作区命名"两处，均复用具名表单组件）。
