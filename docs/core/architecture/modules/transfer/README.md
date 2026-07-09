# Transfer 模块（人物记忆导出/导入）

Status: 前端 UI/Layout 方案已裁决（2026-07-07）；后端/DB 设计定稿（2026-07-07 grill 轮 Q1–Q10）；实现未开始
Scope: Transfer / 迁移阶段的模块级设计文档索引——与 Source Import 完全独立的导出/导入管线

## 本目录文件

| 文件 | 定位 |
|---|---|
| `transfer-backend-design.md` | **后端/DB 实现设计（当前权威）**：现状锚点速查、4 条 Fastify 路由（含守卫与 bodyLimit）、`packages/contracts/src/transfer.ts` 契约形态（包格式/plan/execute/成功响应/错误码）、hash 校验与 id 重映射时序、单事务边界、origin 专列迁移、home-summary 读模型连动、`persona-embedding` 队列新建、实现时验证清单、测试与验收矩阵 |
| `CLAUDE.md` | **验收成本约束**（2026-07-07 起生效）：数据面绑定 `fixtures/chat-acceptance/`（沿用 chat 纪律，单源 + 「博士」/少女双 target）、三链成本账（仅链②消耗 LLM：1 构建 + ≤2 轮 chat；①③零 LLM）、坏包程序化生成不落静态夹具、嵌入断言不轮询 |
| `transfer-execution-master-prompt.md` | **实现轮执行提示词**（整文件贴进新对话使用）：五部结构 High-level 不变量 → 权威文档序 → T1–T6 执行切片（契约→持久化→API→worker→前端→审计）→ 六项测试计划 → 报告结构 |
| `transfer-frontend-design-decisions.md` | **前端实现方案裁决记录（当前权威）**：9 项已裁决 UI/Layout 决策（子路由结构、双导航项、Stepper 导入向导、隐私 Checkbox 门控、嵌入状态静态快照、counterpart 同名默认绑定等）+ 推导决策 + 配套异步嵌入链后端裁决 + 已知代价 + 实现顺序 |

## 决策权威（读这里，不读底稿）

- `docs/core/product/PRD_transfer_v1.md` — 产品真值：决议表 #1–#10、导出文件格式、类型化错误码、与现有阶段关系、non-goals。
- `docs/core/decisions/ADR-020-transfer-export-import-remap.md`（含 2026-07-07 Addendum）— 格式与重映射语义、升格（context→target）唯一合法类别变更方向；Addendum 记录实现层裁决 Q1–Q10（无状态两阶段、20MB JSON body、origin 专列、hash 时序、仅建 Transfer 异步嵌入链、user_self 降级、升格仓库层专用方法、counterpart 决策契约、纯 JSON 导出）与"现有 outbox 嵌入链"事实修正。
- `docs/core/decisions/ADR-019-memory-layout-object-content-map.md` — PersonaDocument v12 五域布局；三增长域中仅 relationship 含工作区相对 id，重映射面因此极小。
- `docs/core/decisions/ADR-018-memory-rag-qdrant-and-local-embedding.md`（含 Addendum）— Qdrant + Byte Ark embedding 端点、条目级嵌入粒度、向量不进 document hash。

## 与其他模块的边界

- 不复用源导入管线，不产生 `source_documents` 等源导入产物；UI 中「Transfer / 迁移」与「Source Import / 源导入」不得混用。
- 嵌入回填走新增 `persona-embedding` 队列（outbox 异步），与 profile-merge 内联嵌入并存（已知不对称，见裁决记录 §4）。
