# Transfer（人物记忆导出/导入）PRD v1

Status: product truth candidate
Owner: Product and engineering
Last Updated: 2026-07-07
Audience: product, design, engineering, implementation agents
Depends On: `docs/core/product/PRD_general.md`, `docs/core/decisions/ADR-020-transfer-export-import-remap.md`
Blocks: Transfer 模块实现

## 0. 一句话定义

Transfer 让用户把人物记忆（PersonaDocument head 快照）以文件形式带出系统，并在另一个（或同一个）部署的新建/已有工作区中恢复为可绑定、可构建、可聊天的一等公民人物。

Transfer 是与 Source Import、Roles、Profile Build、Chat、Trace 并列的**独立阶段**，不复用源导入管线。文档与 UI 中，本模块统一称 **Transfer / 迁移**；现有 Import 阶段限定称呼 **Source Import / 源导入**，两者不得混用。

## 1. 用户故事

1. **导出工作区**：用户在工作区的 Transfer 页一键导出整组人物记忆为单个 JSON 文件（含隐私警示确认）。
2. **导出单个人物**：用户在 Transfer 页选择一个有 active profile 的人物，导出该人物的记忆文件。
3. **导入为新工作区**：用户在 Workbench 选择"从文件导入工作区"，上传工作区级导出文件，系统创建新工作区（名字预填包内名、可改，复用创建工作区表单），恢复全部角色与记忆。
4. **导入单人物到已有工作区**：用户在目标工作区的 Transfer 页上传单人物导出文件，人物以新 target 角色落地；此后该人物可参与 Speaker Binding（`bind_existing`）、继续 Profile Build、Chat、restore、再导出。
5. **升格导入**：用户先导入了人物 A，A 的关系对象 B 被自动建为 context 角色；日后用户再导入 B 的记忆文件，系统通过 provenance 识别出"B 已在此工作区存在为 context 角色"，默认建议**升格**该角色为 target 并在同一 roleId 上落记忆——A 的关系记忆自动接通，不产生重复人物。

## 2. 决议表（全部已裁决，2026-07-07）

| # | 问题 | 决议 |
|---|---|---|
| 1 | 导出深度 | **仅 head 快照**：active PersonaDocument（v12 五域）+ 元数据。不导 commit 历史、evidence 索引、源文档、chat 会话、traces、profile blocks、qdrant 向量（后两者可确定性重建）。evidence id（`src{N}:{sourceMessageId}`）作为**不可验证的 provenance 元数据**原样保留在文档内，目标工作区的 Preview 将其显示为“外部来源，不可跳转”；它不是 model-call Trace 数据，也不作坏链接处理。 |
| 2 | 导入冲突 | 工作区级导入 = 新建工作区，天然无冲突。单人物导入：provenance 命中走决议 #10 升格流程；否则**强制用户重命名**（复用现有角色重命名表单组件），与已有角色同名时阻断下一步 |
| 3 | 关系域 counterpart | **自动创建 context 角色并重映射 id**。导出包携带 counterpart 角色目录（id、displayName、profileClass、origin）；导入时为每个被引用 counterpart 自动建 context 角色。同名已有角色时给出**建议绑定**（用户确认）。理由：v12 关系域以 `counterpartRoleId` 为键；悬空 id 会造成 Preview 断名、chat roleplay `COUNTERPART_ROLE_NOT_FOUND` + FK 失败、LLM 见裸外来 id、后续构建记忆分裂四类延迟故障，而建 context 角色仅一行记录 |
| 4 | 导入后地位 | **一等公民**：可继续 build / chat / restore / 再导出。新增 commit trigger 类型 `memory_import` 开链写 commit #1；该 commit 的 `source_manifest_hash` 指向导出包 manifest hash（provenance 指向"某次导出"而非源文档） |
| 5 | 工作区导出范围 | **全角色注册表 + 全快照**：完整角色表（含无记忆的裸 target、context、other）+ 所有有 active PersonaDocument 角色的 head 快照（**含 user_self**，导出者即用户本人）。角色分类是用户劳动成果，随包保留 |
| 6 | 版本兼容 | **严格拒绝**：包内 `personaSchemaVersion` 与当前系统不一致即类型化错误 `schema_version_mismatch`，提示用新版本重新导出。旧包在系统 schema 升级后作废——此限制写入 §6 限制条款，导出 UI 警示文案需提及"导出文件不承诺跨版本长期可用" |
| 7 | 隐私 | **明文 JSON + 导出确认框隐私警示文案**（内容为从私人对话提炼的真实人物画像，含 `perceivedCounterpartView`，敏感度不低于原始聊天记录）。不做加密（密码遗失=数据永久不可用，且引入额外自由文本输入）。导入侧：zod 全量严格校验 + 文件大小上限 + 类型化错误信封。提示注入面与源导入同级信任（源导入本就接受任意文本，导入记忆不扩大信任边界） |
| 8 | 命名 / IA | 新阶段 **Transfer / 迁移**，路由 `/workspaces/:workspaceId/transfer`。入口：① Workbench 新增"从文件导入工作区"（与新建工作区并列）；② Workspace Home 新增 Transfer 模块卡。模块 readiness：导出侧 ready 条件 = 至少一个角色有 active PersonaDocument；导入侧恒可用 |
| 9 | 执行模型 | 导出：同步 API，即时下载。导入：**同步写核心**（角色 / commit / 文档 / head / profile blocks——blocks 为确定性重建，无 LLM 调用；完成即可聊可绑）+ **qdrant 嵌入经现有 queue_outbox/worker 异步回填**（Byte Ark embedding endpoint，ADR-018 Addendum；向量不进 document hash，与完整性校验无冲突）。UI 注明"导入后短时间内记忆检索可能未预热" |
| 10 | 升格语义 | **Provenance 匹配 + 升格**：导出包每个角色携带 `origin = {workspaceId, roleId}`；导入时自动创建的 context 角色持久化 origin。后续单人物导入时：origin 命中已有 **context** 角色 → 默认建议升格（profileClass context→target，同 roleId 开 `memory_import` 链，关系记忆自动接通，免重命名）；命中已有 **target**（含文档）→ merge 场景，阻断（`person_already_exists`）；无 provenance 但同名 → 升格作为显式选项由用户选择；两者皆无 → 强制重命名新建。**解除 profileClass 创建后不可变约束**（现状 update 路径只允许改名/note），升格是唯一合法的类别变更方向（context→target，且仅由 Transfer 导入触发）——详见 ADR-020。origin 具粘性：再导出时沿用已存 origin（无则取当前 workspaceId+roleId），保证多跳转导下人物身份稳定 |

## 3. 导出文件格式（技术约束）

- **单 JSON 文件**；命名约定形如 `{name}-{date}.persona-transfer.json`（实现时定稿）。
- 顶层字段：
  - `formatVersion` — 导出包结构版本；
  - `personaSchemaVersion` — PersonaDocument schema 版本（当前 v12，ADR-019）；
  - `kind` — `workspace` | `person`；
  - `manifest` — 逐文档 `document_hash` 清单 + 包级 hash。导入时重算比对（`document_hash_mismatch` 拒绝）。PersonaDocument hash 本就排除易变时间戳、依赖确定性排序（ADR-019），直接可用。先例：eval 数据集 `dataset.manifest.json` checksum 绑定（ADR-016）；
  - 角色目录 — 每角色 `{id, displayName, profileClass, identityKind?, origin}`；
  - 文档载荷 — 有 active 文档角色的 PersonaDocument 快照。
- **所有 id 视为不透明文本**，导入端全量重映射（id 是工作区相对外键；跨工作区裸用有误绑与 FK 风险）。
- 类型化错误码（导入侧）：`schema_version_mismatch`、`invalid_transfer_file`、`document_hash_mismatch`、`role_name_conflict`、`person_already_exists`、`file_too_large`。

## 4. 与现有阶段的关系

- **Source Import（源导入）**：完全独立。Transfer 不产生 `source_documents` / `canonical_conversation_messages` / `import_quality_reports`，不进构建管线。
- **Roles / Speaker Binding**：导入落地的 target 角色是普通 workspace role，后续源导入的 speaker 可 `bind_existing` 到它——这是"导入人物参与 RoleBinding"的实现路径，无需 Roles 侧改动。
- **Profile Build**：在导入的 commit #1 之上正常追加 `conversation_profile_merge` commit。链上 `memory_import` 段与本地构建段由 trigger 类型区分，审计可辨。
- **Chat**：导入完成（同步部分）即满足"target + active PersonaDocument"的可聊条件；RAG 召回随嵌入回填变热。
- **Trace / Operations**：Transfer 导入的 commit、版本与 provenance 属于版本页或未来独立 Operations/Audit 业务 read path；它们不进入 model-only Trace。若 Transfer 触发一个 workspace-owned provider/model call，该调用本身才按 `PRD_trace.md` 成为 Trace event。

## 5. Non-goals（v1 显式不做）

1. merge 导入记忆到已有人物的 commit 链（升格是"空 context 角色获得首条链"，不是 merge）。
2. schema 迁移链（严格拒绝策略下无迁移；如未来改变策略需新 ADR）。
3. 导出 commit 历史、evidence 索引、源文档、chat 会话、traces。
4. 加密导出包。
5. counterpart 完整逐个映射向导（v2 候选；v1 仅 provenance 命中建议 + 同名建议绑定）。
6. 跨部署的用户/权限迁移（导出包不含账号信息）。

## 6. 限制条款（对用户可见）

- 导出文件与导出时的 PersonaDocument schema 版本绑定；系统升级 schema 后旧文件不可导入。
- 导出文件为明文，包含敏感人物画像数据，保管责任在用户。
- 导入的人物不携带证据链：其记忆条目的来源引用在新工作区不可跳转验证。
- 导入后短时间内记忆检索（RAG 召回）可能未预热。

## 7. 实现清单附录（供实现轮规划，非本 PRD 交付）

- API：Fastify 路由（export workspace / export person / import workspace / import person / 升格确认）+ Next 同源 proxy + OpenAPI 更新。
- 持久化：`workspace_roles` 增加 origin provenance 字段；commit trigger 枚举增加 `memory_import`；profileClass 升格路径（仅 context→target、仅 Transfer 触发）。
- Postman：复制 `docs/logs/postman/root.json` 至 `docs/logs/postman/version/{YYYYMMDDHHmm}-transfer.json`，覆盖全部成功路径与 §3 全部类型化错误信封。
- Playwright 验证流：导出工作区 → 导入为新工作区 → 校验角色/快照完整；导出单人 → 导入已有工作区 → 源导入 + RoleBinding 绑定该人物 → build 追加 commit → chat 可聊；升格路径（A 导入 → B 作为 counterpart 成 context → 导入 B → 升格 → A 关系记忆接通）。
- 自由文本输入合规：导入涉及的文本输入仅有"人物重命名 / 工作区命名"，均复用现有具名表单组件，符合测试政策（自由文本仅限 chatting）。
- 文件上传控件与既有源导入上传模式对齐。

## 8. Related Sources

- `docs/core/decisions/ADR-020-transfer-export-import-remap.md` — 格式与重映射语义决策
- `docs/core/decisions/ADR-019-memory-layout-object-content-map.md` — PersonaDocument v12 布局
- `docs/core/decisions/ADR-016-agentic-extraction-kill-criterion-verdict.md` / `eval/data/` manifest 先例
- `docs/core/techstack/06-versioning-retention-restore.md` — commit 链与 hash 语义
