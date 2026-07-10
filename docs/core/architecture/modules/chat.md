# Persona Chat 模块（现状真值）

Status: E1–E6 completed，E7（收口 + 盲测#2）未开始；fix/091 Roleplay 照搬矫正已落地（audited 2026-07-10）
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

- **最终成稿 prompt**：默认绑定 `persona-reply-generate.v4`（全中文四层：L0 全局契约常量 `personaChatGlobalContractV1` / L1 世界观 / L2 材料区 / L3 输出规则）；v3 为唯一回滚臂，v1/v2 retired（override 激活即抛错）。供给布局由 orchestrator 按 active promptVersion 分支（`composePersonaSupply`），trace 另记 `identityComposeVersion` 与 `sampleSectionStripped`。见 ADR-017 Addendum（2026-07-10）。
- **gist-only 供给**：语感样本不入 chat 供给（构建侧 `nl-memory-note.v2` + 存量块读时剥离，`DIALOGUE_SAMPLE_LABEL` 常量在 contracts）。见 ADR-019 Addendum C。
- **档位**：`reasoning.effort` 全链路 medium（chat 成稿/merge/extraction；chat-session-summarize 保持 low）；thinking 分治——chat 检索环 disabled、profile-build langchain loop enabled（dev-worker 双模型实例）。
- **遗留（未验收，勿当现状）**：087-A provider 调用观测仅 W1/W2 后端半成品落库（`persona_chat_model_call_refs` 表 + worker hook 未装配，运行时不生效），W3 API/W4 Web 未实施；eval 检查体系、拟真度量化后置。恢复点与完整记录见 `docs/fix/091-chat-roleplay-startup-trace/`。

## 验收成本约束（2026-07-05 起生效；并入原 `modules/chat/CLAUDE.md`）

背景：2026-07-04/05 的真实接口验收做了全量任务（全源导入 + 多目标构建），provider 花费过高。chat 模块后续所有 **provider-backed 真实接口验收测试**（UX 验收、里程碑验收、冒烟）一律遵守：

### 数据限定

1. **唯一导入源**：`fixtures/chat-acceptance/1607-chapter1-feishu.txt`。不得追加其他源文件做验收。
2. **target 角色仅限两位**：`fixtures/chat-acceptance/profile.json` 所列的 **「博士」** 与 **少女**。其余全部说话人一律绑定为 `context` 角色。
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
