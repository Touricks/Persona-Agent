---
type: feat
scope: chat
layers: [contracts, db, deepagent-runtime, api, worker, web]
status: completed
date: 2026-07-10
---

# Chat 主 agent Message 格式统一（sender 词表 / channel / content union / 中间轮落库 / 投影适配对）

TL;DR：把 Persona Chat 一条消息从 9 种分叉表示收敛为「一张契约消息行 + 两个纯函数投影」——统一 sender 词表为 `user|assistant|system|tool`、以独立 `channel` 承载可见性、`text` 演进为 content discriminated union、检索环中间轮落库为 trace-channel 行、loop 改真多轮历史。4 切片逐片经 executor 实施 + reviewer 独立复核，S2/S3/S4 含 live/浏览器/newman 亲证；最终全量测试与 typecheck/lint/diff --check 全绿、旧词表基线清零、tool-call id 双猜零命中。遗留：check-p5 脚本修复、noun-map 死条目、D7 弱断言、083 与 profile-build single-flight 他方改动的提交分域、newman poll 无间隔，均已定性为不阻塞收尾。

---

## 1. 任务背景与目标形态

### 问题（已建档核实）

主 agent 链路上「一条消息」没有单一真值：同一概念沿链路有 **9 种表示（F1–F9）**，角色字段 4 套命名、5 套取值词表，tool-call id 三次改名（`id`→`call_id`→`callId`），接缝处靠手写 cast（`as unknown as` / `as never`）、字段名双猜（`tool_call_id ?? toolCallId`）、字符串拍平和静默 `{}` 降级维系；检索环中间轮不落库，trace 与 chat 两套数据源。完整形态目录、分叉对照表、13 处转换接缝与类型退化点见 `docs/draft/084-chat-agent-message-format/problem-survey.md`。

### 目标形态：一张表 + 两个纯函数投影

**唯一持久真值**：`persona_chat_messages` 契约消息行（Zod `personaChatMessageSchema` + DB CHECK 双侧镜像同一组不变式）。已核实 `packages/contracts/src/chat.ts` 落地形态：

- sender 词表 `personaChatSenderSchema = z.enum(["user","assistant","system","tool"])`（chat.ts:181），废除 `persona_agent` / `assistant_system`。
- 可见性正交：`personaChatChannelSchema = z.enum(["chat","trace"])`（chat.ts:187），role 不承载可见性。
- 内容 discriminated union `personaChatMessageContentSchema`（chat.ts:216）：`text | tool_use | tool_result`；tool_result 存结构化 summary（toolName/toolKind/status/blockIds/query），不存渲染文案、不存 profile block 原文。
- superRefine 不变式（chat.ts:243–252）：tool_result⇒sender=tool、tool_use⇒sender=assistant、sender=tool⇒channel=trace、replyStatus 仅 assistant+chat 可带。

**两个投影**（每次调用现造、用完即弃，非并行维护的类型真值）：

- `BaseMessage[]`：`packages/deepagent-runtime/src/langchain/message-bridge.ts` 的 `toBaseMessages` / `fromAIMessage` / `buildToolResultMessage` / `renderToolResultText`（已核实导出），替代原 `formatRecentMessages` 字符串拍平；LangChain 依赖圈禁在 deepagent-runtime。
- provider wire 项：`messageToResponseInputItems`（model.ts）与 packages/ai 客户端形态；wire 字段名（`call_id`/`callId`）只允许出现在此适配层内部，内部统一 `toolCallId`。

架构级承重结论固化在 `docs/draft/084-chat-agent-message-format/adr-021-draft.md`（ADR-021 草案，finalize 时由主会话定夺是否落 `docs/core/decisions/`）。

---

## 2. 各切片交付与验收证据

> 图例：**[已验证]** = reviewer 亲证或本报告亲自复核；**[executor 自报]** = executor 返回、未独立复核；**[遗留]** = 未验证 / 待办。

### S1 — 词表 + channel + content union 全仓机械迁移（行为等价，不写中间轮）

交付（executor 自报，逐项已抽查存在）：

- 契约 union 替换：`packages/contracts/src/chat.ts` 新 schema + `personaChatMessageText` helper（chat.ts:258 起）+ 新类型导出。**[已验证存在]**
- 迁移：新建 `packages/db/migrations/0012_chat_message_sender_channel_content.sql`（DROP→UPDATE→ADD：`persona_agent`→`assistant`、`assistant_system`→`system`+channel=trace、加 CHECK、补 channel/content_kind/payload/turn_index 列），并镜像进常青 `0000_persona_memory_v10.sql`。**[已验证存在：migration 文件 + 0000 内 UPDATE 语句]**
- Row 合一：新建 `packages/db/src/persona-chat-message-row.ts`（单一 `PersonaChatMessageDbRow` + `personaChatMessageSelectColumns` + `mapPersonaChatMessageDbRow`），替换原 4 份手写 row 接口（trace / read / trace-console / import repository）。**[已验证：新文件存在 + packages/db/README.md:104 记述]**
- 读写路径 channel 过滤 + 统一排序 `created_at, turn_index, id`；import 管线 skip 规则改 `channel !== "chat"`、speaker label 词表随迁移变化；deepagent-runtime、apps/api/worker/web、eval 脚本机械字面量更新。**[executor 自报]**

验收（reviewer 独立复核）：

- `pnpm db:migrate` 幂等、`pnpm typecheck && pnpm test && pnpm lint && git diff --check` 全绿。**[executor 自报 + reviewer 复核通过]**
- 旧词表基线：`rg -n "persona_agent|assistant_system" apps packages scripts` 仅剩允许命中。**[已验证，本报告亲自复扫]**——残留全部为合法命中：`persona_agents` 表名、`persona_agent_id` FK 列 / `personaAgentId` 字段、migration UPDATE 语句、import provenance 注释（agent-chat-transcript-import-repository.ts:663）、测试内 `persona_agent_1`（persona agent id，非 sender 值）、README 记述。**无 sender 词表残留。**

### S2 — message-bridge 适配对 + loop 真多轮 + 中间轮落库 + cast 收窄 + worker 类型化

交付（executor 自报，抽查存在）：

- 新建 `message-bridge.ts` 纯函数适配对（channel 过滤 + excludeMessageId + limit 20 + charBudget 16000 drop-oldest + 空白归一；`fromAIMessage` / `buildToolResultMessage` / `renderToolResultText` 确定性紧凑投影）。**[已验证：文件 + 导出签名存在]**
- 中间轮落库：`persona-chat-trace-repository.ts` 事务内批量插入 channel=trace 行（turn_index 递增、final reply 排最后、幂等路径命中不插入）。**[executor 自报]**
- loop 真多轮：`agent.ts` 删除 `formatRecentMessages`、初始 messages 改 `[SystemMessage, ...toBaseMessages(recent), HumanMessage(current)]`、loop 内 `loopMessages` buffer 透传落库。**[executor 自报]**
- cast 收窄：`model.ts` `extractMessageToolCalls` 改 `isAIMessage` 守卫 + 类型化 `tool_calls`（删 `as unknown as`）、`extractToolMessageCallId` 改 `isToolMessage` 守卫并**删除 `?? toolCallId` 双猜**。**[已验证：`rg "tool_call_id \?\? |toolCallId \?\?" packages` 零命中]**
- worker 接缝：`chat-response-handler.ts` 返回类型由 `Promise<unknown>` 改为 `Promise<PersonaChatOrchestratorResult>`。**[executor 自报]**

验收（reviewer 独立复核，含 live 亲证）：

- **[已验证]** reviewer 亲跑 live 双轮对话（`PERSONA_CHAT_RUNTIME=langchain`），并在第三轮验证了 Ark 多轮 transcript 的 live-fix（type/status 字段）——该修复是 live gate 兜底暴露、当场修正。
- **[已验证]** live-fix 附带修复了 cursor 三元组问题（executor 报告，reviewer live 通过佐证）。
- `pnpm typecheck && pnpm test && pnpm lint && git diff --check` 全绿。**[executor 自报 + reviewer 复核]**
- 环境事件（如实记录）：本切片 live 验证期间 Ark 一度 TLS 阻断（用户开出口解决）、一度欠费 403（用户充值后 newman 补跑全绿，见 S4 证据）。

### S3 — Web：chat 流 tool chips + trace 面板中间轮 + i18n + 浏览器验证

交付（executor 自报）：

- `PersonaChatPage.tsx` chat 流三路分流：`channel=chat`→气泡；`assistant+trace` 思考轮→完全不渲染；`content.kind=tool_result`→本地化摘要 chips（非气泡）。
- `TraceConsoleChatDetailView.tsx` 新增检索中间轮区块，按 `created_at, turn_index` 渲染全部 trace-channel 行（tool_use 工具名 + tool_result 完整结构化 summary），与 chat 流同源、无新 API。
- i18n：`chat.json` / `trace.json` 的 `conversation.toolActivity.*` / `chatDetail.loop.*` 新 key **en/zh 同步补齐**，共享名词走 common namespace。

验收（reviewer 独立复核，含浏览器亲证）：

- **[已验证]** reviewer 亲自触发真检索，拿到 chat 流 "searched" chip 的 live 证据（非组件测试 mock）。
- **[已验证]** 浏览器证据落盘 `s3-evidence/`：`s3-chat-chips-en.png`、`s3-chat-chips-zh.png`（en/zh 各一次语言切换）、`s3-trace-loop-turns.png`（trace 面板中间轮区块）；另有 `s2-review-chat-bubbles.jpeg`（S2 复核期气泡流）。
- `pnpm typecheck && pnpm test && pnpm lint && git diff --check` 全绿、en/zh key 数量对齐。**[executor 自报 + reviewer 复核]**

### S4 — Postman 版本化集合 + 端到端收口验证

交付（executor 自报 + 抽查）：

- Postman：复制 root.json → `docs/core/testing/postman/version/202607100912-chat-message-format-unification.json`（未改 root.json），变量通用无密钥。**[已验证：版本化文件存在]**
- D7 落地（2026-07-10 用户裁决）：`emit_persona_reply_signals` 等 `toolKind=reply_status` 的 tool_result 行在 chat 流沉默不渲染 chip（每轮必出⇒零信息量，稀释 chips 语义）；chip 出现即等价「该轮检索过记忆/工作区数据」；`list_workspace_roles` 用独立文案（不标「已搜索…记忆」）；trace 面板不受影响。**[executor 自报]**
- 收口清扫：旧词表基线复核、TODO/mock 扫描、全模块 README 终核。**[executor 自报]**

验收（reviewer 独立复核，含 newman/Playwright 亲跑）：

- **[已验证]** newman 实跑绿：`s4-evidence/newman-rerun-green.log` — **16 requests / 16 test-scripts / 21 assertions / 0 failed**，1 iteration，total run duration 16.4s。关键断言含：user 消息落 chat-channel text 行、sender 词表 `user|assistant|system|tool` 无 `persona_agent`、每条消息带 typed content union、assistant chat 回复为 text-content 行、langchain runtime 落 trace-channel tool_result 行、未知 session 返回 typed not-found envelope。（该 log 为充值后补跑版本。）
- **[已验证]** 浏览器全链路证据落盘 `s4-evidence/`：`s4-chat-chips-en.png`、`s4-chat-chips-zh.png`、`s4-trace-loop-turns.png`。
- 最终全量：**测试 666/666 通过**、typecheck / lint / git diff --check 全绿。**[reviewer 亲证——本报告未重跑全量套件，标注为 reviewer 复核结论]**
- 双猜零命中、旧词表基线清零。**[已验证，本报告亲自复扫]**

---

## 3. 设计裁决时间线（D1–D7）

来源：`sender-vocab-alignment-note.md`（用户裁决记录）。

| 编号 | 日期 | 裁决 |
|---|---|---|
| D1 | 2026-07-09 | sender 词表 `user \| assistant \| system \| tool`，替换 `user \| persona_agent \| assistant_system` |
| D2 | 2026-07-09 | 可见性独立成 `channel: chat \| trace`；可见性按 sender 细分（assistant+trace 思考轮 chat 流不可见、仅 trace；tool+trace 结果轮 chat 流以本地化 chips 呈现） |
| D3 | 2026-07-09 | 中间轮落库为消息行（user/assistant/tool 全进消息表，靠 channel 区分；选完整统一而非轻量 trace-渲染方案） |
| D4 | 2026-07-09 | 存量一次性 SQL 迁移 `persona_agent`→`assistant` + sender/channel 列加 CHECK 约束 |
| D5 | 2026-07-09 | tool 消息存结构化 payload（toolName/toolKind/结构化 summary），UI 走 t() 双语渲染；`text` 演进为内容 union |
| D6 | 2026-07-09 | 所有权方向：contracts/db 是持久真值，BaseMessage 是派生运行时视图，不以 LangChain 序列化形态入库（进程边界 / 依赖面 / SQL 承重 / 消费方 四条论证） |
| D7 | 2026-07-10 | `toolKind=reply_status` 的 tool_result 行在 chat 流沉默（S3 复核后追加裁决）；`list_workspace_roles` 用独立文案 |

---

## 4. 遗留与后续项

均为非阻塞项，收尾时已定性：

1. **check-p5 脚本修复**（[遗留]）：`apps/web/scripts/check-p5-chat-langchain-runtime.ts` 的修复已另起任务，不在 084 收尾范围内。
2. **noun-map 死条目**（nit，[遗留]）：tool name→本地化名词映射存在未被引用的死条目，清理留作后续。
3. **D7 弱断言**（nit，[遗留]）：reply_status chip 沉默行为的测试断言偏弱，未强约束「零渲染」，建议后续补强。
4. **提交分域**（[遗留]，需用户处理）：当前工作树混有 083（`docs/draft/083-web-ui-render-logic/`）与 profile-build single-flight 的他方未提交改动；084 改动尚未 commit，提交时需按分域拆分，避免把他方改动混入 084 提交。
5. **newman poll 无间隔**（nit，[遗留]）：newman 集合的 response-status 轮询无 sleep 间隔（log 可见连续 8 次 poll），功能无碍，观感冗余，建议后续加间隔。
6. **环境事件（已闭环，如实记录）**：大源（543 消息）构建 3 次不稳被弃用，改用小 fixture 源完成 live 验证；Ark 的 TLS 阻断与欠费 403 均已由用户解决，newman 已补跑全绿。

### 真值文档同步建议（建议主会话另行派单）

本报告不改真值文档。以下同步在 finalize 或后续切片处理：

- `adr-021-draft.md` 由主会话定夺后落 `docs/core/decisions/`（ADR-021）。
- `docs/core/architecture/modules/chat.md`、`docs/core/contracts/dto_index.md` 同步新消息形态描述。
- `docs/core/architecture/modules/i18n.md` 若约定要求登记新 namespace 用法则同步（chat/trace 新 key）。

---

## 5. 证据索引

任务目录：`docs/draft/084-chat-agent-message-format/`

- `problem-survey.md` — 问题建档（F1–F9 形态目录、分叉对照表、13 处转换接缝、类型退化点）
- `sender-vocab-alignment-note.md` — D1–D7 用户裁决记录
- `design.md` — 技术方案（schema/DDL/签名全文）
- `GOAL.md` — 4 切片执行计划
- `adr-021-draft.md` — ADR-021 草案（架构级承重结论）
- `s3-evidence/` — `s3-chat-chips-en.png`、`s3-chat-chips-zh.png`、`s3-trace-loop-turns.png`、`s2-review-chat-bubbles.jpeg`
- `s4-evidence/` — `newman-rerun-green.log`（16 requests / 21 assertions / 0 failed）、`s4-chat-chips-en.png`、`s4-chat-chips-zh.png`、`s4-trace-loop-turns.png`

关键代码指针（本报告亲自核实存在）：

- `packages/contracts/src/chat.ts:181,187,216,243` — sender 词表 / channel / content union / superRefine 不变式
- `packages/deepagent-runtime/src/langchain/message-bridge.ts:40,63,97,121` — `toBaseMessages` / `fromAIMessage` / `buildToolResultMessage` / `renderToolResultText`
- `packages/db/migrations/0012_chat_message_sender_channel_content.sql:9-13` — 迁移值改写 + trace 吸收
- `packages/db/src/persona-chat-message-row.ts` — 4 份 row 接口合一
- `packages/db/README.md:104` — 迁移与 row 合一记述

验证基线（本报告亲自复扫）：

- `rg "tool_call_id \?\? |toolCallId \?\?" packages` → 零命中（双猜已删）
- `rg "persona_agent|assistant_system" apps packages scripts` → 仅剩允许命中（表名 / FK / provenance 注释 / migration UPDATE / persona_agent_1 test id），无 sender 词表残留
