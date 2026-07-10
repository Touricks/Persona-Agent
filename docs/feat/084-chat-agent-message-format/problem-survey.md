# Chat 主 agent Message 格式不统一 — 问题建档

Status: draft（问题固化，不含方案裁决）
Last Updated: 2026-07-09
Scope: Persona Chat 主 agent 全链路（API → orchestrator → LangChain 检索环 → provider → DB → 导入管线）

## 1. 问题陈述

主 agent 链路上"一条消息"没有单一真值形态：同一概念沿链路共有 **9 种表示**（F1–F9），角色字段有 **4 套命名、5 套取值词表**，tool-call id **三次改名**，接缝处靠手写 cast（`as unknown as` / `as never`）、字段名双猜（`tool_call_id ?? toolCallId`）、字符串拍平和静默 `{}` 降级维系。

严格的 `: any` 在 runtime src 中几乎为零（工程上是克制的，边界普遍走 `unknown` + Zod），**真正的问题不是 `any` 字面量，而是接缝处的类型退化与格式分叉**——它们让类型系统在最关键的消息流转边界失效，且每新增一个消费方就要再手写一套转换。

## 2. 形态目录（F1–F9）

### F1. `PersonaChatMessage` — 契约 DTO（链路名义主形态）

- 定义：`packages/contracts/src/chat.ts:179-186`
- 形状：`id / sessionId / sender / text / replyStatus? / createdAt`
- 角色字段 = `sender`，枚举 `user | persona_agent | assistant_system`
- 内容字段 = `text`（单一字符串，无 parts）；tool call **不存在**
- 消费点：orchestrator（`requireUserMessage`、`messages.messages`，orchestrator.ts:232/:255）、API service、worker、web 全用它。

### F2. DB 行类型 — 同一表 4 份手写 row 接口 + 无枚举约束的列

- `PersonaChatMessageRow`：`packages/db/src/persona-chat-trace-repository.ts:718-724`（`sender` 联合 / `text` / `replyStatus: PersonaReplyStatus | null` / `createdAt: Date`）
- `ChatHistoryMessageRow`：`packages/db/src/persona-chat-read-repository.ts:107-112` — 缩减投影，**丢掉 `replyStatus`**
- `ChatMessageRow`（trace console）：`packages/db/src/trace-console-repository.ts:191-199`
- `ChatMessageRow`（import）：`packages/db/src/agent-chat-transcript-import-repository.ts:74-79`
- 列定义：`packages/db/src/schema.ts:443-455` — `sender`、`reply_status` 均为裸 `text()`，**DB 层无枚举约束**；枚举语义由 4 份 row 接口各自复述。

### F3. LangChain `BaseMessage` 家族 — 检索环内部形态

- 构造/消费：`packages/deepagent-runtime/src/langchain/agent.ts:2`（import）、`:79`（`new HumanMessage`）、`:92`（push AIMessage）、`:116/:146`（`new ToolMessage({content, name, tool_call_id})`）
- 角色字段 = `_getType()`，取值 `human | ai | tool | system`
- 内容字段 = `content`（`string | parts[]`，见 model.ts:236 起 `messageContentText`）
- tool calls = `AIMessage.tool_calls[]`（`{name, args, id}`，shared.ts:6-12），tool 结果回填字段名 = `tool_call_id`
- 关键点：当前会话历史**不转成 BaseMessage**，被 `formatRecentMessages`（agent.ts:198-204）拍平成 `${sender}: ${text}` 字符串塞进单个 HumanMessage 的 loop prompt。

### F4. Provider Responses 输入项 — 第 3 套角色词表

- `messageToResponseInputItems`：`packages/deepagent-runtime/src/langchain/model.ts:139-170`
- 角色字段 = `role` **或** `type`（二选一）：`role ∈ system|assistant|user`，`type ∈ function_call|function_call_output`
- 内容字段 = `content:[{type:"input_text"|"output_text", text}]`（用户/系统/助手）或 `output`（tool 结果）或 `arguments`（tool 调用，JSON 字符串）
- tool call id = `call_id`
- 返回类型 `Record<string, unknown>[]` — wire 形态本身不受 TS 结构约束。

### F5. Ark provider 客户端 functionCalls — 第 3 个 tool-call id 名字

- `packages/ai/src/client/ark-responses-client.ts:59`、`packages/ai/src/client/responses-shapes.ts:32-42`
- 形状 `{name, args: Record<string, unknown>, callId}` — tool call id 第三次改名为 `callId`（对比 F3 的 `id`/`tool_call_id`、F4 的 `call_id`）。

### F6. `PersonaReplyGenerateInput` — 最终生成入参（消息概念溶解）

- Schema：`packages/contracts/src/chat.ts`（`personaReplyGenerateInputSchema`）；构造：`buildPersonaReplyGenerateInput`（orchestrator.ts:767 起）
- 用户消息的 role/content 结构被拆成命名字符串字段：`userMessage(string) / historyBlocks(string[]) / profileBlocks(string[]) / personaIdentity?` —— 到这里已不是"消息"结构。

### F7. 历史块字符串 — 同一 DTO[] 两个不同格式化器

- `composeRecentHistoryBlock`（orchestrator.ts:1014-1034）→ `- sender: <s>; text: <t>`（含 `[HistoryBlock]` 包裹、blockId、order 元数据）
- `formatRecentMessages`（agent.ts:198-204）→ `<sender>: <text>`（裸行，截取最近 20 条）
- 同一 `PersonaChatMessage[]` 在最终生成 prompt 与 loop prompt 里是**两套不同的文本表示**。

### F8. `CanonicalConversationMessage` — 导入侧规范消息

- 定义：`packages/contracts/src/source-role.ts:230-244`
- 角色字段 = `sourceSpeakerLabel`（自由标签，非枚举）+ 独立枚举 `messageType`（`human_message | system_message | attachment_marker | unknown`——与 F1 sender 枚举完全不同的一套值）
- 内容 = `text`；id = `id` + `sourceMessageId`；`sourceSpan: z.record(z.string(), z.unknown())` 为松散 provenance 袋。

### F9. `ImportTranscriptMessage` — 主 agent 消息进导入管线的接缝形态

- 定义：`packages/db/src/agent-chat-transcript-import-repository.ts:157-165`；构造 `buildTranscriptMessages`（:562-584）
- `sender` 在此**重命名为 `sourceSpeakerLabel`**（:574），且 `sourceSpan` 里又塞了一份 `{sender}` —— 同一概念在同一对象里两个名字并存。

## 3. 字段名分叉对照表

| 形态 | 角色字段 | 角色取值 | 内容字段 | tool-call 表达 / id 名 |
|---|---|---|---|---|
| F1 DTO | `sender` | user / persona_agent / assistant_system | `text` | 无 |
| F2 DB row（trace） | `sender` | 同 F1 | `text` | 无 |
| F2 DB 列 | `sender`（裸 text） | **无约束** | `text` | 无 |
| F2 ChatHistoryMessageRow | `sender` | 同 F1，**缺 replyStatus** | `text` | 无 |
| F3 LangChain | `_getType()` | human / ai / tool / system | `content`（str\|parts） | `tool_calls[{name,args,id}]`，回填 `tool_call_id` |
| F4 Provider 项 | `role` 或 `type` | system/assistant/user 或 function_call/function_call_output | `content[{type,text}]` / `output` / `arguments` | inline，id = `call_id` |
| F5 Ark 客户端 | — | — | — | `{name,args,callId}`，id = `callId` |
| F6 GenerateInput | （溶解） | — | `userMessage`/`historyBlocks`/`profileBlocks` | 无 |
| F7 历史串 ×2 | `sender:` 前缀 / `<sender>:` 前缀 | 复用 F1 值 | 冒号后文本 | 无 |
| F8 Canonical | `sourceSpeakerLabel` + `messageType` | 自由标签 + human_message/system_message/attachment_marker/unknown | `text` | 无 |
| F9 ImportTranscript | `sourceSpeakerLabel`（+ sourceSpan.sender） | user / persona_agent | `text` | 无 |

核心分叉：

1. **角色 4 套命名、5 套词表**，且 `persona_agent ↔ ai ↔ assistant` 无统一映射表；`assistant_system` 在 LangChain/provider 侧无对应值。
2. **tool-call id 三次改名**：`id`（F3）→ `call_id`（F4）→ `callId`（F5）；model.ts:185 还要 `tool_call_id ?? toolCallId` 猜下划线/驼峰两种写法。
3. **内容从结构化到字符串再到溶解**：`text` → `content(str|parts)` → `content[]/output/arguments` → F6 命名字符串字段；历史被两个格式化器（F7）各拍平一次。
4. **replyStatus 投影不一致**：F1/F2(trace)/schema 有，`ChatHistoryMessageRow` 与 import row 无——同一表不同读路径字段集不同。

## 4. 转换接缝清单

| # | 函数 | 位置 | 方向 |
|---|---|---|---|
| 1 | `mapPersonaChatMessageRow` | persona-chat-trace-repository.ts:1001-1011 | F2→F1 |
| 2 | `insertChatMessage` | persona-chat-trace-repository.ts:716 起 | 入参→F2→F1 |
| 3 | `listPersonaChatMessages` | persona-chat-trace-repository.ts（service 调用 persona-chat-service.ts:103） | F2→F1 |
| 4 | `composeRecentHistoryBlock` | orchestrator.ts:1014 | F1→F7(a) |
| 5 | `formatRecentMessages` | langchain/agent.ts:198 | F1→F7(b) |
| 6 | `buildPersonaReplyGenerateInput` | orchestrator.ts:767 | F1→F6 |
| 7 | `messageToResponseInputItems` | langchain/model.ts:139 | F3→F4 |
| 8 | `normalizeToolCalls` | langchain/shared.ts:6 | F3→本地 toolcall |
| 9 | `extractMessageToolCalls`（手 cast） | langchain/model.ts:173 | F3→F4 |
| 10 | `extractToolMessageCallId`（手 cast + 双猜） | langchain/model.ts:183 | F3→F4 |
| 11 | `extractFunctionToolCalls` / `parseToolArguments` | ai/src/client/responses-shapes.ts:32/:45 | provider 原始→F5 |
| 12 | `buildTranscriptMessages` | agent-chat-transcript-import-repository.ts:562 | F2→F9 |
| 13 | 导入管线 F9→F8 | agent-chat-transcript-import-repository.ts / source-role 契约 | F9→F8 |

组合根（worker 注入，无 cast）：`apps/worker/src/dev-worker.ts:72-78`。

## 5. 类型退化点清单（按危险度分组）

### 5a. 手写 cast（类型系统被绕过）

- `langchain/model.ts:174` — `message as unknown as {tool_calls?: ...}`：从 BaseMessage 掏 tool_calls。
- `langchain/model.ts:184-185` — `message as unknown as Record<string, unknown>` 后 `record.tool_call_id ?? record.toolCallId`：**同一字段猜两个名字**，字段名分叉的直接后果。
- `langchain/model.ts:52` — bindTools 返回 `as never`。
- `langchain/agent.ts:61-62` — `llm: input.model as never`、`tools: input.tools as never`（createReactAgent 入参双 `as never`）。
- `langchain/agent.ts:59` — `createPersonaChatReactAgentHarness` 返回类型直接 `unknown`。
- `langchain/model.ts:228` — `schema as JsonSchemaObject`（未校验断言）。

### 5b. 静默降级（错误被吞）

- `langchain/shared.ts:9` — 非法 tool args 静默降级为 `{}`。
- `ai/src/client/responses-shapes.ts:45-58` — `parseToolArguments`：`JSON.parse` 失败/非对象静默返回 `{}`，畸形 tool 参数无痕消失。
- `responses-shapes.ts:61-67` — provider JSON 解析失败返回 `{invalidProviderJson}`，报错延迟到 schema 层。
- `ai/src/client/chat-session-summarize-provider.ts:130` — `(parsedJson as Record<string, unknown>).summary` 手 cast 取字段。

### 5c. 接缝类型擦除

- `apps/worker/src/chat-response-handler.ts:8/:17` — `generateReply(...): Promise<unknown>` / `handleChatResponseTask(...): Promise<unknown>`：orchestrator 结果类型在 worker 接缝被抹掉。

### 5d. `Record<string, unknown>` 松散袋

- `packages/contracts/src/chat.ts:247-248` — `personaChatToolCallSchema.inputSummary/outputSummary` 为 `z.record(z.string(), z.unknown())`。
- orchestrator.ts:116-117/:124-125 — `redactedResponse` / `tokenUsage?` / `inputSummary` / `outputSummary`。
- source-role.ts — `sourceSpan` 松散 provenance 袋。

### 5e. DB 弱约束

- `packages/db/src/schema.ts:449-450` — `sender` / `reply_status` 裸 `text()` 列无枚举；枚举语义分散在 4 份手写 row 接口 + Zod parse 各自维护。

## 6. 影响分析：合理边界 vs 事故性分叉

**合理的边界形态**（改动收益低，wire/领域语义确属不同概念）：

- F4 provider Responses wire 格式、F5 Ark 客户端形态——外部协议决定，只能适配。
- F8 `CanonicalConversationMessage`——导入侧"带 provenance 的原始发言"与 chat 运行时消息确属不同领域概念。
- F6 生成入参的溶解——deliberate 设计（provider 只见拼好的 prompt 块），可接受。

**事故性分叉**（无设计理由，纯维护负债，是本档要解决的主体）：

1. **两个历史格式化器**（F7）：同一 DTO[] 两套文本格式，模型在 loop 与 final 看到的历史长得不一样，且改一处忘一处。
2. **tool-call id 三次改名 + 双猜**：model.ts:185 的 `tool_call_id ?? toolCallId` 是分叉已经造成 bug 面的证据。
3. **4 份手写 DB row 接口**：同表枚举复述 4 次，加字段要改 4 处；`ChatHistoryMessageRow` 已经丢了 `replyStatus`。
4. **F9 的 sender/sourceSpeakerLabel 并存**：同一对象里同一概念两个名字。
5. **角色词表无显式映射**：`persona_agent↔ai↔assistant` 的对应关系散落在各转换函数的 if 分支里，没有一处单一真值。
6. **DB 列无枚举约束**：脏数据可入库，运行时才炸。

## 7. 候选统一方向（未定案，仅列不裁决）

> 本档只固化问题，不做方案裁决。以下方向供后续 tech-designer 设计讨论。

- **A. contracts 收敛单一角色词表 + 显式映射表**：`sender` 枚举为唯一真值，LangChain/provider 词表通过一个集中导出的双向映射函数换算，删除散落的 if 分支。
- **B. tool-call id 统一命名**：内部形态统一一个名字（如 `toolCallId`），wire 边界的 `call_id`/`callId` 只允许出现在 F4/F5 适配层内部；删除 model.ts:185 的双猜。
- **C. DB row 接口合一**：4 份 row 接口收敛为 db 包单一导出 + 显式投影类型（`Pick<...>`），`replyStatus` 丢失问题随之消除；评估 `sender`/`reply_status` 列加 CHECK/enum 约束的迁移成本。
- **D. 历史格式化器合一**：`composeRecentHistoryBlock` 与 `formatRecentMessages` 收敛为一个格式化器（或一个格式化器的两个显式变体），loop 与 final 历史文本一致。
- **E. LangChain 桥类型化**：`extractMessageToolCalls`/`extractToolMessageCallId` 用 LangChain 导出的 `AIMessage`/`ToolMessage` 具体类型收窄替代 `as unknown as`；`as never` 双 cast 评估是否可用泛型参数消除。
- **F. 静默 `{}` 降级改为显式 rejected 记录**：shared.ts:9 与 parseToolArguments 的吞错路径至少要在 trace 里留痕（部分已有 rejected 记录，需补齐 parse 层）。
- **G. worker 接缝去 `unknown`**：chat-response-handler 直接引用 orchestrator 的结果类型。

## 8. 证据核实说明

关键 file:line 已在建档会话中直接读文件核实：model.ts:139-187、orchestrator.ts:1014-1034、agent.ts:1-239（全文）、chat.ts:179-207、source-role.ts:230-244。其余条目来自全链路只读扫描，方案设计阶段引用前建议二次确认行号（代码演进会漂移）。
