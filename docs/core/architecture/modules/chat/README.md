# Persona Chat 模块（现行事实索引）

Status: E1–E6 completed，E7（收口 + 盲测#2）未开始（audited 2026-07-06）
Scope: Persona Chat 的 LangChain 运行时、工具面 v2、记忆 RAG 与会话身份——现行权威文档索引

## 本目录文件

| 文件 | 定位 |
|---|---|
| `chat-execution-plan.md` | **执行计划 E1–E7（当前权威）**：2026-07-05 裁决整编（v12 插入 E2、字节 embedding+qdrant、工具接口规范）、Agentopia 源码校准三域形状、压测四项必改并入、阶段定义与依赖图 |
| `CLAUDE.md` | **验收成本约束**（2026-07-05 起生效）：真实接口验收单源（fixtures/chat-acceptance/1607-chapter1）+ 双 target（「博士」/少女）+ 单次提取。验收夹具（源文件与 profile.json 人物清单）在根 `fixtures/chat-acceptance/`（git 跟踪，scripts/eval 使用） |
| `chat-product-requirements.md` | **Persona Chat PRD**：产品目标 R1–R3、用户故事、上下文组成、回答规范（2026-07-06 自 customers/ 移入） |
| `chat-roadmap.md` | 里程碑 M1–M6 产品视图；**执行序列已被 `chat-execution-plan.md` E 系列取代**（映射见其 Status 行） |
| `agentopia-mapping.md` | 与 Agentopia（arXiv:2606.07513）的借鉴映射说明；论文与表格截图在 `docs/reference/agentopia/` |
| `quality_roadmap.md` | 产品级质量指标与 P0/P1/P2 路线图（产品级文档，按用户裁决随 chat 材料存放于此） |

## 决策权威（读这里，不读底稿）

- `../../../decisions/ADR-008~011`：LangChain 标准组件、Ark Responses custom adapter、checkpointer `trace_only`（禁 PostgresSaver/LangSmith）、否决 `deepagents` 包改用 `createReactAgent`。
- `../../../decisions/ADR-017`：工具面 v2 七工具终形态 + fixed-plan-parity 三项限定解冻。
- `../../../decisions/ADR-018`（含 Addendum）：记忆 RAG 用 Qdrant + 字节 Ark embedding 端点。
- `../../../decisions/ADR-019`（含 Addendum A/B）：记忆布局对齐 Agentopia memory files，PersonaDocument v12（decision 扁平 append、topic entries、relationship perceivedCounterpartView）。

## 相关文档去向（2026-07-06 重整）

- 产品文档：chat PRD 与 roadmap 现已在本目录（见上表；曾短暂收拢于 docs/customers/，后按用户裁决移回）。`docs/customers/` 现只存放面向客户撰写的介绍与部署文档。
- 设计底稿（权威已移交 ADR，仅存档）：p6/p7/p8、LangChain 复杂度分析与五阶段迁移计划 → `docs/archive/chat-module/`。
- 执行提示词（goal-master-prompt、chat-execution-master-prompt）与 P1–P5 / E1–E6 验收报告、盲测 JSON、evidence 截图 → `docs/archive/chat-module/`（report/ 子目录）。
- Agentopia 论文表格截图与 paper.pdf → `docs/reference/agentopia/`。
- 基础 API 事实：会话/消息 API 基线见 `../../techstack/14-chat-session-message-api.md`；运行时编排原则见 `../../techstack/04-deepagent-toolcall-runtime.md`（工具面以 ADR-017 为准）。

## 备注

- 原索引中「decision_action Map 化 → personaBuild 域另立计划」的表述已被 ADR-019 Addendum A3 推翻（改为插入 chat E2 执行），以 ADR 为准。
- E7 启动前先读 `chat-execution-plan.md` §E7 与 `CLAUDE.md` 成本约束；E7 要求同步更新 `../../../contracts/screen-to-contract-matrix.md`。
