# Persona Chat 模块（现状真值）

Status: E1–E6 completed，E7（收口 + 盲测#2）未开始；fix/091 Roleplay 照搬矫正已落地（audited 2026-07-10）；fix/094 087-A Trace 观测接线 + 推理参数 env 化已落地（audited 2026-07-11）；fix/097 user_self 前端唯一性守卫 + Trace 消息下钻入口已落地、087-A 观测链路运行时验收补做通过（audited 2026-07-11）
Scope: Persona Chat 的 LangChain 运行时、工具面 v2、记忆 RAG 与会话身份——本模块现状真值单页

> 本页为 chat 模块的现状真值（module single source of truth）：并入原 `modules/chat/README.md` 索引与 `modules/chat/CLAUDE.md` 验收成本约束；过程/设计文档已外迁类型目录（见下表新路径）。

## 现行权威文档

| 文档 | 定位 | 现路径 |
|---|---|---|
| Persona Chat PRD | 产品目标 R1–R3、用户故事、上下文组成、回答规范 | `docs/core/product/PRD_chat.md` |
| 执行计划 E1–E7（当前权威） | v12 插入 E2、字节 embedding+qdrant、工具接口规范、Agentopia 三域形状校准、压测四项并入、阶段定义与依赖图 | `docs/feat/069-chat-execution-plan.md` |
| 里程碑 roadmap M1–M6 | 产品视图；执行序列已被 E 系列取代（superseded） | `docs/feat/070-chat-roadmap.md` |
| Agentopia 借鉴映射 | 与 Agentopia（arXiv:2606.07513）的借鉴映射说明；论文与表格截图见 `docs/reference/agentopia/` | `docs/feat/057-chat-agentopia-mapping.md` |
| 质量指标路线图 | 产品级质量指标与 P0/P1/P2 路线（评测方案） | `docs/eval/058-evaluation-quality-roadmap.md` |

## 决策权威（读这里，不读底稿）

- `docs/core/decisions/ADR-008-langchain-standard-components-for-persona-chat.md`、`docs/core/decisions/ADR-009-provider-adapter-for-langchain-persona-chat.md`、`docs/core/decisions/ADR-010-langgraph-checkpointer-not-product-truth.md`、`docs/core/decisions/ADR-011-deepagents-package-rejected-for-persona-chat.md`：LangChain 标准组件、Ark Responses custom adapter、checkpointer `trace_only`（禁 PostgresSaver/LangSmith）、否决 `deepagents` 改用 `createReactAgent`。
- `docs/core/decisions/ADR-017-chat-tool-surface-v2-and-fixed-plan-parity-unfreeze.md`：工具面 v2 七工具终形态 + fixed-plan-parity 三项限定解冻。
- `docs/core/decisions/ADR-018-memory-rag-qdrant-and-local-embedding.md`（含 Addendum）：记忆 RAG 用 Qdrant + 字节 Ark embedding 端点。
- `docs/core/decisions/ADR-019-memory-layout-object-content-map.md`（含 Addendum A/B）：记忆布局对齐 Agentopia memory files，PersonaDocument v12（decision 扁平 append、topic entries、relationship perceivedCounterpartView）。
- `docs/core/decisions/ADR-021-chat-message-single-truth.md`：消息单一真值——契约消息行（sender 四值 `user|assistant|system|tool` + `channel: chat|trace` + content union）为唯一持久真值，BaseMessage 与 provider wire 为纯函数投影（message-bridge 适配对）；中间轮落库 channel=trace 与 trace 面板同源；chat 流 chips 按 sender/toolKind 细分（reply_status 沉默）。
- 基础 API 事实：会话/消息 API 基线见 `docs/core/techstack/14-chat-session-message-api.md`（消息形态以 ADR-021 为准，`persona_agent`/顶层 `text` 已废除）；运行时编排原则见 `docs/core/techstack/04-deepagent-toolcall-runtime.md`（工具面以 ADR-017 为准）。

## fix/091 现状事实（2026-07-10 落地）

- **最终成稿 prompt**：`persona.reply.generate.v1` surface 绑定唯一 canonical `prompt.persona.reply.generate.v1`（全中文四层：L0 全局契约常量 `personaChatGlobalContractV1` / L1 世界观 / L2 材料区 / L3 输出规则）。该 v1 保留重置前当前有效内容的逐字节语义；非当前 prompt source、回滚臂与兼容 fallback 已物理移除。供给布局固定为独立契约 `compose-persona-supply.v6`，不再按 `promptVersion` 分支；trace 仍记录独立的 `identityComposeVersion` 与 `sampleSectionStripped`。见 ADR-017 Addendum（2026-07-10）与 101 canonical-v1 baseline（2026-07-12）。
- **gist-only 供给**：语感样本不入 chat 供给（构建侧 `nl-memory-note.v2` + 存量块读时剥离，`DIALOGUE_SAMPLE_LABEL` 常量在 contracts）。见 ADR-019 Addendum C。
- **档位**：`reasoning.effort` 全链路 medium（chat 成稿/merge/extraction；chat-session-summarize 保持 low）；thinking 分治——chat 检索环 disabled、profile-build langchain loop enabled（dev-worker 双模型实例）。**（094 起）** D4 各档位/thinking 值现为 env 可配置默认值——代码默认即 D4 裁决值，`.env.local` 可覆盖（本地 merge 档已设 low）；见下「fix/094 现状事实」与 `apps/worker/src/model-reasoning-config.ts`。
- **观测演进**：087-A/094 的 Chat 专用 provider trace 曾完成接线，现已被 101 workspace-wide model-call observability clean cutover 取代；旧 writer、嵌套路由与混合 Trace 面板不再是当前读写路径。当前真值见 `docs/core/techstack/07-trace-console-local-workspaces.md` 与 ADR-022；091 的历史恢复记录仍在 `docs/fix/091-chat-roleplay-startup-trace/`。

## fix/094 现状事实（2026-07-11 落地）

094（原 092，完整记录 `docs/fix/094-profile-build-cost-trace/`）接线了 087-A 的 provider 调用观测遗留，并把 chat 推理参数 env 化：

- **087-A Trace（历史，101 已取代）**：094 曾以 Chat 专用引用行与 payload 接通观测。101 clean cutover 已删除该专用 writer/API/Web consumer；当前 `ArkResponsesClient` 的 workspace handoff 把 Chat 与非 Chat 调用统一写入 DB/outbox，worker 生成 immutable recovery copy 和 MinIO `${workspaceId}/trace/events.json` canonical snapshot。授权后的 canonical list/detail 是唯一 Trace 读面，旧表/对象仅为 inert history，不参与回填或 fallback。契约仍集中于 `packages/contracts/src/trace-console.ts`。
- **Chat 推理参数 env 化**：`PERSONA_CHAT_REPLY_REASONING_EFFORT`（默认 medium）、`PERSONA_CHAT_RETRIEVAL_THINKING`（默认 disabled）集中于 loader `apps/worker/src/model-reasoning-config.ts`；默认值即 091/D4 行为，未设 env 字节复现，非白名单值启动抛错。

## fix/097 现状事实（2026-07-11 落地）

097（完整记录 `docs/fix/097-chat-self-guard-trace-drilldown/`）为纯 web 前端修复：

- **user_self 前端唯一性守卫**：每工作区最多一个「我本人」人物的约束此前只有后端层（DB 局部唯一索引 `workspace_roles_user_self_unique_idx` + `USER_SELF_ROLE_ALREADY_EXISTS` 映射）；097 补前端预防层——`CreatePersonDialog` 接受 `selfPersonExists`，为 true 时「这是我本人」复选框禁用（覆盖 `defaultIsSelf`）且文案切换 `createPerson.selfExistsHint`；Chat「将聊天导入记忆」区块在已有 user_self 时不再渲染「新建我的人物」次要入口（零归属人边缘分支主按钮保留）。角色加载中/失败窗口守卫求值 false，仍由后端 409 兜底。
- **Trace 消息级下钻（历史，101 已取代）**：097 曾补齐 `/trace/chat/...` 的消息级入口；101 clean cutover 已物理删除该嵌套路由与专用区块。当前入口统一为 `/workspaces/:workspaceId/trace`，详情为 `/workspaces/:workspaceId/trace/model-calls/:modelCallId`，只呈现模型输入、输出与执行元数据。
- **087-A 运行时证据（历史）**：097 的旧链路验收仍是当时实现的过程证据，但不再描述当前 writer/read source。101 的 d064-owned API/worker/MinIO/provider 与 Browser evidence 才是当前 workspace-wide Trace 的放行门。

## 验收成本约束（2026-07-05 起生效；并入原 `modules/chat/CLAUDE.md`）

背景：2026-07-04/05 的真实接口验收做了全量任务（全源导入 + 多目标构建），provider 花费过高。chat 模块后续所有 **provider-backed 真实接口验收测试**（UX 验收、里程碑验收、冒烟）一律遵守：

### 数据限定

1. **唯一导入源**：`fixtures/chat-acceptance/1604-chapter0-feishu.txt`。不得追加其他源文件做验收。
2. **target 角色仅限两位**：`fixtures/chat-acceptance/profile.json` 所列的 **雷利尔** 与 **索琳蒂丝**。其余全部说话人一律绑定为 `context` 角色。
3. **不做重复提取**：每次验收一个源、单次导入、单次构建；不测试多次提取的漂移性（漂移性评测归 eval-harness E2 轨道，用 `eval/data/` checksum 绑定数据集，不在真实接口验收范围内）。

### 执行纪律

- 验收前依旧走 External Provider Gate（TEXT_*；E4 起加 EMBEDDING_* 字节端点与 qdrant，见 ADR-018 Addendum），健康检查用最小请求，不跑全量。
- 已完成构建的 persona commit 在同一验收周期内**复用**（chat 侧验收不重新 build；只有 build 侧代码变更才触发一次新构建）。
- 若某项验收确需突破上述限定（如多源回归），先向用户说明预估成本并获批，再执行。
- E4 A/B 评测的数据集与成本控制遵循 quality roadmap §2 与 `eval/data/` checksum 纪律，不受第 1–2 条限定，但同样禁止未获批的全量跑测。

## 备注

- E7 启动前先读 `docs/feat/069-chat-execution-plan.md` §E7 与本页「验收成本约束」；E7 要求同步更新 `docs/core/contracts/screen-to-contract-matrix.md`。
- 「decision_action Map 化 → personaBuild 域另立计划」的旧表述已被 ADR-019 Addendum A3 推翻（改为插入 chat E2 执行），以 ADR 为准。
- 设计底稿（权威已移交 ADR，仅存档）：p6/p7/p8、LangChain 复杂度分析与五阶段迁移计划、执行提示词与 E1–E6 验收报告/盲测 JSON/证据截图 → `docs/archive/chat-module/`。
