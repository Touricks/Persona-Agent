# ADR-021: Chat 消息单一真值 —— 契约消息行 + 两个纯函数投影

Status: Accepted (2026-07-10)
Date: 2026-07-09
Upstream: docs/feat/084-chat-agent-message-format/{problem-survey.md, sender-vocab-alignment-note.md, design.md}（实施与验收证据同目录）
Relates: ADR-017（工具面 v2）、ADR-018（RAG 遥测 never model-visible）

## Context

Persona Chat 主 agent 链路上"一条消息"曾有 9 种表示（F1–F9）：角色字段 4 套命名 5 套词表、tool-call id 三次改名（`id`/`call_id`/`callId` + `tool_call_id ?? toolCallId` 双猜）、同一 DTO[] 两个历史格式化器、同表 4 份手写 row 接口、当前会话历史被拍平成字符串塞进 loop prompt。检索环中间轮（assistant tool_use 轮、tool 结果轮）不落库，trace 与 chat 两套数据源。用户裁决方向 D1–D7（见 Upstream 的 sender-vocab-alignment-note.md），本 ADR 固化其架构级承重结论。

## Decision

1. **持久真值唯一**：`persona_chat_messages` 契约消息行（Zod `personaChatMessageSchema` + DB CHECK 双侧镜像同一组不变式）是逻辑消息的唯一持久真值。消息行是唯一需要 schema 治理、迁移、约束的资产。
2. **两个纯函数投影**，每次调用现造、用完即弃，不是并行维护的类型真值：
   - `BaseMessage[]`：deepagent-runtime 内 `toBaseMessages` / `fromAIMessage` 适配对（langchain/message-bridge.ts），替代 formatRecentMessages 字符串拍平；LangChain 依赖圈禁在 deepagent-runtime。
   - provider wire 项：`messageToResponseInputItems`（model.ts）与 packages/ai 客户端形态；wire 字段名（`call_id`/`callId`）只允许出现在此适配层内部，内部统一 `toolCallId`。
   - 不以 LangChain 序列化形态入库：回复生成跨进程（API 落库 + outbox，worker 重读历史），`BaseMessage[]` 物理上只是 worker 单次调用的局部变量；存 blob 会绑架 durable 数据、杀死列级 CHECK 与 SQL 承重查询。
3. **词表与可见性正交**：sender = `user | assistant | system | tool`（与 provider 词表对齐；LangChain `human/ai/tool/system` 经 message-bridge 单点映射）；可见性由独立 `channel: chat | trace` 承载，role 不承载可见性。`assistant_system` 废除，语义由 `channel: trace` 吸收。
4. **中间轮落库为消息行**（channel=trace，与最终回复同事务、同 trace 关联、turn_index 定序）；trace 面板与 chat 流同源。chat 流呈现按 sender 与 toolKind 细分（D2 修订版 + D7）：
   - `assistant`+trace 思考轮：chat 流完全不可见，仅 trace 面板显示；
   - `tool`+trace 检索类结果轮（profile_read 等）：chat 流以本地化摘要 chips（"已搜索xxx记忆"，t() 渲染，非气泡）出现，完整结构留在 trace 面板；`list_workspace_roles` 因查询对象是角色注册表而非记忆，使用独立文案；
   - `tool`+trace 的 reply_status 类结果轮（`emit_persona_reply_signals`，每轮必出）：chat 流沉默不出 chip（D7，2026-07-10 用户裁决：恒定出现即零信息量；chip 出现由此精确等价"该轮检索过记忆/工作区数据"），trace 面板完整显示。
   - 过往轮次的 trace 行不回灌 loop prompt。
5. **内容为 discriminated union**：`text | tool_use | tool_result`。tool 结果存结构化 summary（toolName/toolKind/status/blockIds/query 等），不存渲染文案（UI 走 t() 双语）、不存 profile block 原文（正文真值在 persona_profile_blocks）。
6. **审计表并存不合并**：`persona_chat_tool_calls` 保留为后端审计遥测（含非对话轮条目与 RAG retrievalMeta）。消息行是模型可见对话真值，审计行永不进入模型投影——合并会迫使 ADR-018 的 never-model-visible 遥测进入投影源。

## 无损性口径

"消息行 ↔ BaseMessage 双向无损"限定为：**结构**（角色、顺序、toolCallId/toolName/args）与**模型作者内容**（user/assistant 文本）字节级往返；tool 输出有意重投影为 `renderToolResultText(summary)` 紧凑文本。理由：tool 输出原文已有独立真值且体量大；跨轮历史默认只含 chat 行，中间轮重建服务于 trace 重放与 eval，紧凑投影足够。

## Consequences

- 正向：加字段只改一处（行 schema + 映射器）；4 份 row 接口收敛为 1 份导出 + 显式 Pick 投影；`tool_call_id ?? toolCallId` 双猜、`as unknown as` 掏 tool_calls、字符串拍平全部删除；DB CHECK 使脏词表数据无法入库；trace 面板与 chat 流同源。
- 代价：`personaChatMessageSchema` 破坏性变更（`text` → `content`，枚举改值）波及全仓 26 文件，一次机械迁移波收口；消息列表每次 langchain 回复新增 ~2×rounds 行 trace 数据（rounds≤6 封顶，索引覆盖，分页留作后续）。
- 存量迁移：一次性 SQL 将 `persona_agent`→`assistant`（`assistant_system` 无生产者，防御性改 `system`+trace），CHECK 重建，channel/content_kind/payload/turn_index 列补齐；历史 canonical `source_speaker_label='persona_agent'` 作为 provenance 不改写（语义承重在 `origin='synthetic'`）。
- 实施验证（2026-07-10 收口）：Ark Responses 多轮回灌要求 assistant 历史项携带 `type:"message"` + `status:"completed"`（S2 live 发现并修复）；live 双轮 + 幂等重放 + Playwright 气泡流/chips/trace 面板、newman 版本化集合（16 requests / 21 assertions）全绿。

## Alternatives rejected

- 存 LangChain 序列化消息（additional_kwargs blob）：框架绑架 durable 数据、破坏 CHECK 与 SQL 承重、db/api/web 被拖进框架依赖。
- 轻量方案（中间轮只进 trace 表不落消息行）：用户已裁决选完整统一（D3），trace/chat 双源正是本次要消除的分叉。
- 顶层保留 `text` 兼容字段：双字段两真值，改一处忘一处复发。
- toolCall 审计表并入消息行：retrievalMeta 泄入模型投影源，或消息行被非对话条目污染。
- reply_status chip 常显（"每个 tool_result 行都可见"不变量）：每轮必出 ⇒ 零信息量且稀释 chips 语义，被 D7 否决。
