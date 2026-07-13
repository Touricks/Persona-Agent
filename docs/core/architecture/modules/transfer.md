# Transfer 模块（人物记忆导出/导入，现状真值）

Status: 前端 UI/Layout 方案已裁决（2026-07-07）；后端/DB 设计定稿（2026-07-07 grill 轮 Q1–Q10）；实现已提交（874c152），真值由 ADR-020 + 代码 README 承载
Scope: Transfer / 迁移阶段的模块级真值——与 Source Import 完全独立的导出/导入管线

> 本页为 transfer 模块的现状真值（module single source of truth）：并入原 `modules/transfer/README.md` 索引与 `modules/transfer/CLAUDE.md` 验收成本约束；设计/执行文档已外迁类型目录（见下表新路径）。

## 现行权威文档

| 文档 | 定位 | 现路径 |
|---|---|---|
| 后端/DB 实现设计 | 现状锚点速查、4 条 Fastify 路由（含守卫与 bodyLimit）、`packages/contracts/src/transfer.ts` 契约形态、hash 校验与 id 重映射时序、单事务边界、origin 专列迁移、home-summary 读模型连动、`persona-embedding` 队列新建、测试与验收矩阵 | `docs/feat/076-transfer-backend-design.md` |
| 前端实现方案裁决 | 9 项已裁决 UI/Layout 决策（子路由、双导航项、Stepper 导入向导、隐私 Checkbox 门控、嵌入状态静态快照、counterpart 同名默认绑定等）+ 推导决策 + 配套异步嵌入链后端裁决 + 已知代价 + 实现顺序 | `docs/feat/077-transfer-frontend-design-decisions.md` |
| 实现轮执行提示词 | 五部结构：High-level 不变量 → 权威文档序 → T1–T6 执行切片（契约→持久化→API→worker→前端→审计）→ 六项测试计划 → 报告结构 | `docs/feat/078-transfer-execution-master-prompt.md` |

## 决策权威（读这里，不读底稿）

- `docs/core/product/PRD_transfer.md` — 产品真值：决议表 #1–#10、导出文件格式、类型化错误码、与现有阶段关系、non-goals。
- `docs/core/decisions/ADR-020-transfer-export-import-remap.md`（含 2026-07-07 Addendum）— 格式与重映射语义、升格（context→target）唯一合法类别变更方向；Addendum 记录实现层裁决 Q1–Q10（无状态两阶段、20MB JSON body、origin 专列、hash 时序、仅建 Transfer 异步嵌入链、user_self 降级、升格仓库层专用方法、counterpart 决策契约、纯 JSON 导出）。
- `docs/core/decisions/ADR-019-memory-layout-object-content-map.md` — PersonaDocument v12 五域布局；三增长域中仅 relationship 含工作区相对 id，重映射面因此极小。
- `docs/core/decisions/ADR-018-memory-rag-qdrant-and-local-embedding.md`（含 Addendum）— Qdrant + Byte Ark embedding 端点、条目级嵌入粒度、向量不进 document hash。

## 与其他模块的边界

- 不复用源导入管线，不产生 `source_documents` 等源导入产物；UI 中「Transfer / 迁移」与「Source Import / 源导入」不得混用。
- 嵌入回填走新增 `persona-embedding` 队列（outbox 异步），与 profile-merge 内联嵌入并存（已知不对称，见裁决记录 §4）。

## 验收成本约束（2026-07-07 起生效；并入原 `modules/transfer/CLAUDE.md`）

沿用 chat 模块成本纪律（见 `docs/core/architecture/modules/chat.md` 的「验收成本约束」节），Transfer 所有 **provider-backed 真实接口验收**（UX 验收、里程碑验收、冒烟）遵守以下限定。核心事实：三条 Playwright 验收链中**只有链②消耗 LLM provider**。

### 数据限定

1. **唯一数据集**：`fixtures/chat-acceptance/`（`1604-chapter0-feishu.txt` 单源 + `profile.json` 双 target 雷利尔/索琳蒂丝，其余说话人一律 context）。不得为 Transfer 验收追加新源文件或新数据集。
2. **验收工作区复用**：Transfer 验收的源工作区 = 按 chat 成本纪律构建的既有验收工作区（persona commit 同周期复用）。Transfer 侧不为导出而重新 build——只有 build 侧代码变更才触发一次新构建。
3. **坏包夹具程序化生成**：契约测试所需坏包（hash 篡改 / 版本失配 / kind 错位 / 超大文件）一律测试内由好包程序化篡改生成，不落静态夹具文件。

### 三链成本账（验收前对照）

| 链 | 内容 | provider 消耗 |
|---|---|---|
| ① 工作区往返 | 导出验收工作区 → 导入为新工作区 → 角色注册表/快照/origin 结构比对断言 | **零 LLM**（嵌入回填经 outbox 异步，断言不等待预热） |
| ② 单人导入全链 | 导出雷利尔 → 导入另一工作区 → 源导入（同一 `1604-chapter0`）→ speaker `bind_existing` → build 追加 `conversation_profile_merge` → chat 冒烟 | **唯一消耗链**：1 源导入 + 1 构建 + chat ≤2 轮 |
| ③ 升格接通 | 导入雷利尔 → 索琳蒂丝作为 counterpart 自动落 context → 导入索琳蒂丝包 → 升格 → 雷利尔关系记忆同 roleId 接通（Preview 断名恢复断言） | **零 LLM** |

链①③先跑、链②最后跑；链②构建产物同周期内可再复用。

### 执行纪律

- 验收前走 External Provider Gate：链② `TEXT_*`；嵌入断言涉及时加 `EMBEDDING_*` + `QDRANT_URL`。健康检查用最小请求，不跑全量。
- `embeddingIndexing` 字段断言只验 `"queued" | "unavailable"` 静态值，**不轮询、不等待向量预热**（RAG 召回质量归 chat/eval 轨道）。
- Postman 版本化集合与契约测试（hash 失配/版本失配/同名阻断/merge 阻断/409 replan/file_too_large）全程**零 provider 依赖**。
- 若某项验收确需突破上述限定（如多源回归、真实大包压测），先向用户说明预估成本并获批，再执行。
