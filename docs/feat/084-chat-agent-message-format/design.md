# Chat 主 agent Message 格式统一 — 技术方案

Status: 设计定稿（待实施；上游裁决 D1–D6 见 sender-vocab-alignment-note.md，本方案不复议）
Last Updated: 2026-07-09
Upstream: problem-survey.md（F1–F9 形态与 13 接缝）、sender-vocab-alignment-note.md（D1–D6 用户裁决）
Downstream: GOAL.md（切片执行计划）、adr-021-draft.md（所有权决策 ADR 草案）

## 0. 目标形态（一句话）

**一张表 + 两个纯函数投影**：`persona_chat_messages` 契约消息行是唯一持久真值；`BaseMessage[]`（`toBaseMessages`/`fromAIMessage`，deepagent-runtime 内）与 provider wire 项（`messageToResponseInputItems`，圈禁 model.ts + packages/ai）都是每次调用现造、用完即弃的函数输出。角色词表全链路 `user | assistant | system | tool`，可见性由独立 `channel: chat | trace` 承载，检索环中间轮落库为 trace-channel 消息行，内容从单一字符串演进为 discriminated union。

## 1. 对 problem-survey 的一处事实修正

§5e 称"DB 层无枚举约束"仅对 drizzle `schema.ts:449-451`（裸 `text()`）成立；实际 SQL 引导脚本 `packages/db/migrations/0000_persona_memory_v10.sql:373` 已有 `CHECK (sender IN ('user','persona_agent','assistant_system'))`，`:375` 已有 reply_status CHECK。因此 D4 迁移必须 **DROP 旧 CHECK → UPDATE 值 → ADD 新 CHECK**，且按 0011 迁移已确立的惯例（见 `0011_persona_commit_trigger_memory_import.sql` 头注释）**同步改写常青 0000 引导脚本**供新建测试 schema 使用。

## 2. Contracts 变更（packages/contracts/src/chat.ts）

### 2.1 新 schema 全文（替换 `personaChatMessageSchema`，现位于 chat.ts:179-186）

```ts
// D1: the single sender vocabulary for the whole chain (LangChain human/ai/tool/system maps to it
// via the message-bridge table; provider wire roles stay confined to the model.ts adapter).
export const personaChatSenderSchema = z.enum(["user", "assistant", "system", "tool"]);

// D2: visibility is channel-owned, never role-owned. chat = user-visible conversation;
// trace = retrieval-loop intermediate turns. Chat-stream presentation splits by sender (D2
// 修订版): assistant+trace stays fully hidden; tool+trace renders as localized activity chips
// ("已搜索xxx记忆"); trace views render all trace rows in full.
export const personaChatChannelSchema = z.enum(["chat", "trace"]);

// Unified internal tool-call id name (problem-survey direction B, load-bearing for ToolMessage
// reconstruction). Wire names call_id/callId may only appear inside the F4/F5 adapters.
export const personaChatToolCallRefSchema = strictContractObject({
  toolCallId: z.string().min(1),
  toolName: z.string().min(1),
  args: z.record(z.string(), z.unknown())
});

// D5: structured, typed summary core for tool_result rows. NO rendered UI text and NO raw profile
// block bodies live here (UI renders via t(); block bodies stay in persona_profile_blocks).
// retrievalMeta (RAG telemetry) is deliberately absent: message rows project into model input,
// and retrievalMeta is backend-owned, never model-visible (it stays on persona_chat_tool_calls).
export const personaChatToolResultSummarySchema = strictContractObject({
  section: z.string().min(1).optional(),
  query: z.string().min(1).optional(),
  profileBlockIds: z.array(z.string().min(1)).default([]),
  outputLength: z.number().int().nonnegative().optional(),
  emptySection: z.boolean().optional(),
  error: z.string().min(1).optional()
});

// D5: text evolves into a content union. kind=text keeps today's shape; tool_use is the
// assistant turn that requested tools; tool_result is one tool's structured outcome.
export const personaChatMessageContentSchema = z.discriminatedUnion("kind", [
  strictContractObject({ kind: z.literal("text"), text: z.string().min(1) }),
  strictContractObject({
    kind: z.literal("tool_use"),
    text: z.string().optional(), // assistant may emit thinking text alongside tool calls
    toolCalls: z.array(personaChatToolCallRefSchema).min(1)
  }),
  strictContractObject({
    kind: z.literal("tool_result"),
    toolCallId: z.string().min(1),
    toolName: z.string().min(1),
    toolKind: personaChatToolKindSchema,
    status: z.enum(["succeeded", "rejected", "failed"]),
    summary: personaChatToolResultSummarySchema
  })
]);

export const personaChatMessageSchema = strictContractObject({
  id: idStringSchema,
  sessionId: idStringSchema,
  sender: personaChatSenderSchema,
  channel: personaChatChannelSchema,
  content: personaChatMessageContentSchema,
  replyStatus: personaReplyStatusSchema.optional(),
  createdAt: isoDateTimeStringSchema
}).superRefine((message, ctx) => {
  // Cross-field invariants (mirrored by DB CHECKs, §3):
  if (message.content.kind === "tool_result" && message.sender !== "tool") {
    ctx.addIssue({ code: "custom", message: "tool_result content requires sender 'tool'." });
  }
  if (message.content.kind === "tool_use" && message.sender !== "assistant") {
    ctx.addIssue({ code: "custom", message: "tool_use content requires sender 'assistant'." });
  }
  if (message.sender === "tool" && message.channel !== "trace") {
    ctx.addIssue({ code: "custom", message: "tool messages are trace-channel only." });
  }
  if (message.replyStatus !== undefined && !(message.sender === "assistant" && message.channel === "chat")) {
    ctx.addIssue({ code: "custom", message: "replyStatus belongs to assistant chat replies only." });
  }
});

// Convenience text projection for consumers that only want display/summary text.
export function personaChatMessageText(message: PersonaChatMessage): string | undefined {
  return message.content.kind === "tool_result" ? undefined : message.content.text;
}
```

新增导出类型：`PersonaChatSender`、`PersonaChatChannel`、`PersonaChatMessageContent`、`PersonaChatToolCallRef`、`PersonaChatToolResultSummary`。

### 2.2 破坏性说明

- 顶层 `text: string` **移除**（clean break，不留双字段两真值）。消费方（orchestrator `userMessage.text`、web `message.text`、eval/check 脚本、测试）全部改走 `content`/`personaChatMessageText`。monorepo 同仓同发，无跨版本兼容窗口需求。
- `sender` 枚举值 `persona_agent`/`assistant_system` 删除。`assistant_system` 全链路无生产者（note 事实 2），删除零数据风险。
- `personaChatToolCallSchema`（chat.ts:240-251，trace 审计表 DTO）**不动**。与消息行的关系见 §6。

## 3. DB 变更（packages/db）

### 3.1 迁移文件 `packages/db/migrations/0012_chat_message_sender_channel_content.sql`

```sql
-- 084: unify chat message sender vocabulary (D1), add channel visibility (D2), evolve content to a
-- typed union carrier (D5), and add deterministic in-transaction ordering (turn_index).
-- Pattern follows 0011: rebuild CHECKs here, mirror the same final shape into the evergreen 0000
-- bootstrap for fresh test schemas.

ALTER TABLE persona_chat_messages DROP CONSTRAINT IF EXISTS persona_chat_messages_sender_check;

-- D4: one-shot value rewrite. assistant_system has no producers; the UPDATE is defensive.
UPDATE persona_chat_messages SET sender = 'assistant' WHERE sender = 'persona_agent';
UPDATE persona_chat_messages SET sender = 'system' WHERE sender = 'assistant_system';

ALTER TABLE persona_chat_messages ADD COLUMN channel text NOT NULL DEFAULT 'chat';
-- Ex-assistant_system rows carried trace-only semantics; absorb them into channel=trace.
UPDATE persona_chat_messages SET channel = 'trace' WHERE sender = 'system';

ALTER TABLE persona_chat_messages ADD COLUMN content_kind text NOT NULL DEFAULT 'text';
ALTER TABLE persona_chat_messages ADD COLUMN payload jsonb;
ALTER TABLE persona_chat_messages ADD COLUMN turn_index integer NOT NULL DEFAULT 0;
ALTER TABLE persona_chat_messages ALTER COLUMN text DROP NOT NULL;

ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_sender_check
  CHECK (sender IN ('user','assistant','system','tool'));
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_channel_check
  CHECK (channel IN ('chat','trace'));
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_content_kind_check
  CHECK (content_kind IN ('text','tool_use','tool_result'));
-- Shape invariants mirroring the contract union:
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_content_shape_check
  CHECK (
    (content_kind = 'text' AND text IS NOT NULL AND payload IS NULL)
    OR (content_kind = 'tool_use' AND payload IS NOT NULL)
    OR (content_kind = 'tool_result' AND payload IS NOT NULL AND text IS NULL)
  );
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_tool_trace_check
  CHECK (sender <> 'tool' OR channel = 'trace');
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_reply_status_scope_check
  CHECK (reply_status IS NULL OR (sender = 'assistant' AND channel = 'chat'));

CREATE INDEX chat_messages_session_channel_idx
  ON persona_chat_messages(session_id, channel, created_at, turn_index);
```

同步改写：
- `0000_persona_memory_v10.sql:369-380` 的 `persona_chat_messages` DDL 改为上述最终形态（新列 + 新 CHECK + 新索引），注释同步（`:380` 提及 persona_agent）。
- `packages/db/src/schema.ts:443-456` drizzle 定义加 `channel`、`contentKind`、`payload`（jsonb）、`turnIndex` 列。
- reply_status 的 CHECK 已存在于 0000（`:375`），值不变，保留。

### 3.2 存储映射（DTO union ↔ 列）

| content.kind | text 列 | payload 列 |
|---|---|---|
| `text` | 正文 | NULL |
| `tool_use` | 可空（assistant 附带文本） | `{"toolCalls":[{toolCallId,toolName,args}]}` |
| `tool_result` | NULL | `{toolCallId,toolName,toolKind,status,summary}` |

选择"保留 text 列 + 附加 payload"而非"单一 content jsonb"：所有既有 SQL 读路径（import `listChatMessages`、history block、eval 脚本、summarizer）在 `channel='chat'` 过滤后行都是 kind=text，`text` 列语义不变，SQL 改动最小；jsonb 单列会把纯文本行也塞进松散袋、破坏 ILIKE 与 CHECK 可读性。

### 3.3 排序承重：`turn_index`

现状隐患：`recordPersonaChatTurn` 在**同一事务**插入 user + persona 两行（persona-chat-trace-repository.ts:456/:466），pg `now()` 事务内恒定 → 两行 created_at 相同，排序退化到随机 UUID `id ASC`。中间轮落库后一个事务最多插入十几行，必须显式排序：

- `insertChatMessage` 增加 `turnIndex` 入参（默认 0）；同事务批量插入按 0..N 递增。
- 所有消息列表 SQL 的 ORDER BY 统一为 `created_at ASC, turn_index ASC, id ASC`（站点：trace repo `listPersonaChatMessages` :368、read repo `listChatHistoryMessages` :773、import `listChatMessages` :554、trace-console 对应查询、eval 脚本）。

### 3.4 Row 接口合一（problem-survey 方向 C，纳入本方案）

新文件 `packages/db/src/persona-chat-message-row.ts`：

```ts
// The ONE row interface + SELECT column list + row→DTO mapper for persona_chat_messages.
export interface PersonaChatMessageDbRow {
  id: string;
  sessionId: string;
  sender: PersonaChatSender;
  channel: PersonaChatChannel;
  contentKind: "text" | "tool_use" | "tool_result";
  text: string | null;
  payload: unknown;                    // jsonb; validated by the contract schema in the mapper
  replyStatus: PersonaReplyStatus | null;
  turnIndex: number;
  createdAt: Date;
}
export const personaChatMessageSelectColumns: string; // shared SELECT fragment (aliased camelCase)
export function mapPersonaChatMessageDbRow(row: PersonaChatMessageDbRow): PersonaChatMessage;
```

替换四处手写接口：
- `persona-chat-trace-repository.ts:181-188` `PersonaChatMessageRow` → 直接用 `PersonaChatMessageDbRow`；`mapPersonaChatMessageRow`（:1001-1010）移入新模块。
- `persona-chat-read-repository.ts:107-112` `ChatHistoryMessageRow` → `Pick<PersonaChatMessageDbRow, "id" | "sender" | "text" | "createdAt">`（replyStatus 丢失问题随合一消除——投影显式化）。
- `trace-console-repository.ts:191-198` `ChatMessageRow` → `PersonaChatMessageDbRow`。
- `agent-chat-transcript-import-repository.ts:74-79` `ChatMessageRow` → `Pick<PersonaChatMessageDbRow, "id" | "sender" | "channel" | "text" | "createdAt">`。

### 3.5 写路径改造（persona-chat-trace-repository.ts）

- insert 站点 sender 值：`:387` 保持 `"user"`；`:469`/`:508` `"persona_agent"` → `"assistant"`（channel `"chat"`，contentKind `"text"`）。
- SQL 字面量：`:431` `pcm_reply.sender = 'persona_agent'` → `pcm_reply.sender = 'assistant' AND pcm_reply.channel = 'chat'`；`:932` 同改；`:438`/`:681`/`:703` 的 `sender='user'` 不变。
- `RecordPersonaChatReplyForUserMessageInput`（:97-116）新增字段：

```ts
loopMessages?: PersonaChatLoopMessageInput[];   // D3: retrieval-loop intermediate turns
```

```ts
export interface PersonaChatLoopMessageInput {
  sender: "assistant" | "tool";
  content: PersonaChatMessageContent;            // tool_use | tool_result | text
}
```

事务内在 trace 插入后、final reply 前批量插入（channel `'trace'`、traceId 挂当前 trace、turn_index 递增；final reply turn_index 排最后）。幂等：`getExistingReplyForUserMessage` 命中即整体短路（:497-500），重放不重复插中间轮。`recordPersonaChatTurn` 同步支持。

## 4. deepagent-runtime 变更

### 4.1 新模块 `packages/deepagent-runtime/src/langchain/message-bridge.ts`（D6 适配对）

```ts
// The ONE contract↔LangChain role mapping (problem-survey direction A) and the pure projection
// pair (D6). No other file may branch on sender↔message-type correspondence.

export const senderByMessageType = {
  human: "user", ai: "assistant", system: "system", tool: "tool"
} as const satisfies Record<string, PersonaChatSender>;

// Projection 1: contract rows -> LangChain messages (pure, lossless for user/assistant text and
// tool_call structure; tool_result content is the deterministic renderToolResultText projection).
export function toBaseMessages(
  messages: readonly PersonaChatMessage[],
  options: {
    channel: PersonaChatChannel;      // orchestrator loop passes "chat" (中间轮不回灌 prompt)
    excludeMessageId?: string;        // current user message, appended separately
    limit?: number;                   // default 20 (RECENT_HISTORY_LIMIT parity)
    charBudget?: number;              // default 16_000; drop-oldest when exceeded
  }
): BaseMessage[];

// Projection 2 (inverse): one loop AIMessage -> a persistable trace-channel row input.
// Splits an AIMessage with tool_calls into a tool_use row; a plain AIMessage into a text row.
export function fromAIMessage(message: AIMessage): PersonaChatLoopMessageInput;

// Builds the tool-result row input at the point where the loop already holds typed metadata.
export function buildToolResultMessage(input: {
  toolCallId: string; toolName: string; toolKind: PersonaChatToolKind;
  status: "succeeded" | "rejected" | "failed";
  summary: PersonaChatToolResultSummary;
}): PersonaChatLoopMessageInput;

// The single deterministic textual projection of a tool_result payload — used both by
// toBaseMessages (ToolMessage.content) and by any prompt-side rendering. Kills F7 duality:
// after this change exactly one string formatter remains per position by design
// (composeRecentHistoryBlock for the final generate input, renderToolResultText for tool turns).
export function renderToolResultText(content: Extract<PersonaChatMessageContent, { kind: "tool_result" }>): string;
```

无损性口径（写进 ADR-021）：user/assistant 文本与 tool_call 结构（toolCallId/toolName/args）字节级往返；tool 输出**有意**只存结构化 summary，重建 ToolMessage 时走 `renderToolResultText` 紧凑投影——原始 profile block 正文已在 `persona_profile_blocks` 有真值，复制进消息行既重复存储又把记忆正文泄进 chat 行；跨轮历史默认只取 `channel === "chat"`（下 §4.2），中间轮重建面向 trace 重放/eval，紧凑投影足够。

### 4.2 检索环改造（langchain/agent.ts）

- 删除 `formatRecentMessages`（:198-204，F7(b) 消亡）。
- `buildLoopPrompt`（:176-190）去掉 `recentMessages:` 行；prompt + runtime context 改为 `SystemMessage`。
- `runLangChainRetrieval` 的初始 messages（:79）改为：

```ts
const messages: BaseMessage[] = [
  new SystemMessage(buildLoopPrompt(input)),
  ...toBaseMessages(input.recentMessages, { channel: "chat", excludeMessageId: input.userMessageId }),
  new HumanMessage(input.userMessageText)
];
```

- 新增 loop 内 message buffer：每次 `messages.push(response)`（:92）同时 `loopMessages.push(fromAIMessage(response))`；每次 `messages.push(new ToolMessage(...))`（:116/:146）同时 push `buildToolResultMessage(...)`（成功分支 summary 取 `summarizeProfileBlock` 同源的结构化字段 + blockIds；rejected 分支 status `"rejected"` + error）。ToolMessage 的 `tool_call_id` 与行内 `toolCallId` 同源（`toolCall.id`）。
- `PersonaChatLangChainRetrievalResult` 新增 `loopMessages: PersonaChatLoopMessageInput[]`；`finishLangChainRetrieval` 透传。

**Token 预算裁决**（D6 连带项）：
- 保留 20 轮上限（与现 `RECENT_HISTORY_LIMIT`、`.slice(-20)` 对齐），新增总量护栏 `charBudget = 16_000` 字符，超限从最旧轮起整轮丢弃（确定性，不切半条消息）；每条消息文本沿用 `\s+`→空格归一。
- 相比拍平串，多轮真历史的增量仅为 provider 每条 input item 的角色包装开销（数十 token/条），量级可忽略；用户消息本身受 `sendPersonaChatMessageRequestSchema` 4000 字符上限约束。
- 历史只含 `channel === "chat"` 行——**过往轮次的中间轮不回灌 loop prompt**（涟漪面清单明确要求，防 trace 轮污染与 token 膨胀）。当轮的 tool 轮在 `messages` 局部数组内自然存在，不受此过滤影响。
- `maxOutputTokens: 1024` 与 `maxToolRounds` 不变。

### 4.3 orchestrator.ts

- `requireUserMessage`（:964-971）：谓词补 `message.channel === "chat"`，取文改 `content.kind === "text"` 收窄（user 行恒为 text，防御性检查）。
- `composeRecentHistoryBlock`（:1013-1034）：过滤 `channel === "chat"`，行渲染改用 `personaChatMessageText`；保留（final generate 的 F6 溶解设计维持，与 loop 的 BaseMessage 历史各司其位）。
- `retrieveForRuntime`/`generateReply`：langchain 分支把 `langchainRetrieval.loopMessages` 传入 `recordPersonaChatReplyForUserMessage`（:309 调用点新增 `loopMessages` 字段）；fixed 分支与 fallback 分支传 `[]`（fixed plan 无对话轮，其 tool 调用仍只记审计表）。fallback 时已跑过的 langchain 轮的 loopMessages **一并落库**（与现有 toolCalls 合并行为 :475 对齐，trace 真实性）。
- `PersonaChatReplyPersistenceInput`（:129-146）新增 `loopMessages?`。

### 4.4 LangChain 桥 cast 收紧（problem-survey 方向 E，顺带收益）

langchain/model.ts：
- `extractMessageToolCalls`（:173-180）：入参收窄为 `AIMessage`（`messageToResponseInputItems` :145 分支内用 `@langchain/core/messages` 的 `isAIMessage` 守卫），直接读类型化 `message.tool_calls`，删除 `as unknown as`。
- `extractToolMessageCallId`（:183-187）：用 `isToolMessage` 守卫后读类型化 `message.tool_call_id`，**删除 `tool_call_id ?? toolCallId` 双猜**（方向 B 收口：wire 名 `call_id` 只存在于本文件 :150/:162 与 packages/ai `callId` :87 的适配层内部）。
- `bindTools`/`createReactAgent` 的 `as never`（model.ts:52、agent.ts:61-62）：LangChain 泛型不变式所致，本方案不动（harness 仅兼容探针使用），在 ADR 中记为已知边界。

### 4.5 worker 接缝去 unknown（方向 G）

`apps/worker/src/chat-response-handler.ts:7-9/:17`：`ChatResponseOrchestrator.generateReply` 与 `handleChatResponseTask` 返回类型改 `Promise<PersonaChatOrchestratorResult>`（从 `@persona-memory/deepagent-runtime` 导入；worker 已依赖该包，dev-worker.ts:72-78 组合根不变）。

## 5. Import 管线（agent-chat-transcript-import-repository.ts）

- skip 规则：`buildTranscriptMessages`（:562-595）`row.sender === "assistant_system"`（:566）→ `row.channel !== "chat"`；计数字段 `skippedAssistantSystemMessageCount` → `skippedTraceMessageCount`（BuiltTranscript :166-171、manifest :614、warnings 文案 :722-725 同步）。
- `sourceSpeakerLabel` 词表：`"user" | "persona_agent"` → `"user" | "assistant"`（ImportTranscriptMessage :157-164、SourceSpeakerRow :101、speakers/bindings :651-663/:754-765、manifest 键 `personaAgentMessageCount` → `assistantMessageCount`）。
- summarizer 过滤（:275-276）：`sender === "user" || sender === "persona_agent"` → `channel === "chat"` 且 sender user/assistant；speaker 映射 `assistant → "persona"`（`ChatSessionSummarizer` 接口 :59-66 的 `speaker: "user" | "persona"` 不变，是 provider prompt 词汇）。
- **存量 canonical/source_speakers 行不迁移**：`source_speaker_label` 是自由 provenance 标签（F8 合理边界），历史事实不改写；新导入写 `assistant`。语义承重在 `origin='synthetic'` 标记（:710），不在标签串。幂等重放读已存 bindings，对标签值无断言（:369-388），无兼容风险。

## 6. trace toolCall 表与消息行的关系（自由度裁决）

**并存，不合并、不加外键**：
- `persona_chat_messages`（channel=trace）= **模型可见的对话轮真值**——仅检索环真实发生的 assistant/tool 轮；是 `toBaseMessages` 的投影源。
- `persona_chat_tool_calls` = **后端审计遥测**——含大量非对话轮条目（`fetch_persona_identity`、`directed_relationship_supply`、`assess_persona_reply_status`、`generate_persona_reply`、fixed-plan 调用、unknown-tool rejected），且携带 `retrievalMeta` RAG 遥测（ADR-018 规定 never shown to the model）。若合并，要么审计行混入模型投影源（泄遥测），要么消息行塞非对话条目（污染真值）。
- 两者经 `toolCallId`（消息行 payload）与 `userMessageId`/`traceId` 弱关联足够 trace 面板对齐渲染；不设 FK 避免审计写入约束住对话写入。

## 7. Web 变更（apps/web）

依 D2 修订版（sender-vocab-alignment-note.md"可见性按 sender 细分"小节，用户原始需求原文："assistant在chat阶段不可见……tool在chat阶段以'已搜索xxx记忆'出现"）：trace-channel 行在 chat 流**按 sender 分流**，不是整体隐藏：

| 行 | chat 流 | trace 面板 |
|---|---|---|
| `assistant` + trace（tool_use 思考轮） | 完全不可见 | 显示（工具名 + args 摘要） |
| `tool` + trace（tool_result 轮） | 本地化摘要 chips（非气泡） | 显示完整结构化 summary |

- `PersonaChatPage.tsx` 气泡流（:1124 map 处）改三路分流：`channel === "chat"` → 既有气泡 `renderMessage`（:1139 二值判断在 chat-channel 内继续成立）；`sender === "assistant" && channel === "trace"` → 跳过；`content.kind === "tool_result"`（sender=tool，恒 trace-channel）→ `renderToolActivityChip`。
- **tool chips 设计**：新增 `renderToolActivityChip(message, t)` —— 与 persona 气泡同侧（左对齐）的一行小号 Chip，无气泡边框/背景，字号与不透明度低于正文，视觉定位是对话间的"活动痕迹"而非发言；失败/拒绝态换 warning 配色（沿用页面既有 `warningChipSx` 体系）。文案按 payload 走 `t()`（i18n key 收在 `chat:conversation.toolActivity.*`）：
  - 成功检索类：zh `已搜索「{{name}}」记忆` / en `Searched "{{name}}" memory`（key `toolActivity.searched`；`{{name}}` 由 toolName→本地化名词映射，映射同放 locale 文件，如 relationship→关系/relationship）；history 工具：zh `已查阅历史会话` / en `Reviewed past sessions`（`toolActivity.history`）；
  - `summary.emptySection`：中性色，zh `「{{name}}」暂无记忆` / en `No "{{name}}" memory yet`（`toolActivity.empty`）；
  - `status === "rejected" | "failed"`：warning 色，zh `检索「{{name}}」未完成` / en `Lookup "{{name}}" incomplete`（`toolActivity.failed`）；
  - 全部 key 在 `apps/web/src/i18n/locales/{en,zh}/chat.json` 同步补齐，禁止内联字面量（`react/jsx-no-literals` 棘轮已覆盖 chat 模块）。
- 正文 :1153/:1161 与 :641/:661/:1059-1076/:1833 的 `.text`/`persona_agent` 改走 `content` + 新枚举。latest-message 轮询签名（:1059）基于 chat-channel 行计算，防 trace 行触发误刷新（tool chips 随列表刷新自然出现）。
- `TraceConsoleChatDetailView.tsx`：:427-435 的 sender 查找改 `assistant`+channel；新增"检索中间轮"区块：按 turn 顺序渲染**全部** trace-channel 行——tool_use 行显示工具名列表 + args 摘要，tool_result 行显示完整结构化 summary（status/blockIds/query/emptySection chips），文案走 `t()`（`trace:chatDetail.loop.*`），en/zh 同步补齐。
- `apps/web/scripts/check-p5-chat-langchain-runtime.ts:12/:217` 词表同步。

## 8. API 兼容与过渡

- `GET .../messages`（apps/api/src/persona-chat-service.ts:103 → 同一 `personaChatMessageListResponseSchema`）行为变化：(a) 行形状 `text` → `content` + 新增 `sender/channel` 值域；(b) langchain 会话回复后列表**多出 trace-channel 行**。web 同仓同发无跨版本窗口；对外唯一契约消费者是 Postman 集合与 eval/check 脚本，均在切片内同步。
- 不做双字段兼容 shim（`text` 并行保留会造成两真值，违背 D6）。
- Postman：复制 `docs/core/testing/postman/root.json` → `version/{YYYYMMDDHHmm}-chat-message-format-unification.json`，新增/更新 case：发消息响应断言 `message.content.kind === "text"` 与 `channel === "chat"`；列表断言含 channel 字段、chat 行可渲染；回复完成后（langchain runtime）断言存在 `channel === "trace"` 且 `content.kind === "tool_result"` 的行；既有典型错误 envelope 断言照搬。root.json 不动；旧版本集合是历史快照不回改。
- eval 脚本 SQL（scripts/eval/persona-chat-{topichint-sampling:268, signal-eval:278, blindtest-e1:209, machine-metrics:180,346,406}.ts）`sender='persona_agent'` → `sender='assistant' AND channel='chat'`，排序补 turn_index。eval 数据集内容（eval/data/）不含 chat 消息行，manifest 无需重生成。

## 9. 自由度裁决汇总（一句话理由）

| # | 裁决 | 理由 |
|---|---|---|
| 1 | 内容 union：`content` discriminated union（text/tool_use/tool_result），DB 用 text 列 + payload jsonb 双列承载 | 纯文本行 SQL 零改动，jsonb 只装结构化分支，CHECK 可表达 |
| 2 | 顶层 `text` 删除，clean break | 双字段=两真值，违背 D6 单一真值 |
| 3 | tool 输出存结构化 summary，不存原文；ToolMessage 重建走 `renderToolResultText` | 块正文已有真值，复制即重复存储+泄记忆正文；无损口径限定为结构与模型作者内容 |
| 4 | toolCall 表与消息行并存（§6） | retrievalMeta 永不可模型可见，合并必污染一侧 |
| 5 | 中间轮持久化：loop 结束后与 reply 同事务批量落库，非流式逐条写 | 原子+幂等免费复用；loop 失败回退 fixed 不留残行 |
| 6 | 排序：新增 `turn_index` 列 | 同事务 now() 恒定，id 是随机 UUID，无它则同轮行序不定（顺带修存量隐患） |
| 7 | loop 历史：SystemMessage(prompt)+真多轮(chat-channel, 20 轮, 16k 字符护栏 drop-oldest)+HumanMessage(当前) | 与现截断语义对齐，增量仅角色包装开销；中间轮不回灌 |
| 8 | 方向合并：A、B、C、D、E(部分)、G 并入；F（静默 `{}` 降级）排除 | A/B/C/D 是本方案承重件；E 的 model.ts 收窄顺带；F 是独立吞错治理，另立后续项 |
| 9 | `as never`×3（bindTools/createReactAgent）保留 | LangChain 泛型不变式，harness 非主链路，收益/风险比不划算 |
| 10 | 历史 source_speakers 标签不迁移 | provenance 是历史事实；语义承重在 origin 列 |
| 11 | 需要 ADR：是（ADR-021 草案随附） | 消息真值所有权 + 词表是跨包长期约束，属架构决策层级 |
| 12 | migration 同时改常青 0000 | 0011 已确立该仓惯例，fresh test schema 依赖 0000 |

## 10. 风险与回滚

| 风险 | 缓解 |
|---|---|
| Ark endpoint 对跨轮多轮 transcript（assistant output_text + 历史 function_call 项不出现——历史只含 chat 行，无 tool 项回灌）的行为差异 | S2 切片 External Provider Gate：live 跑一次双轮会话验证 loop 与 final 输出；`messageToResponseInputItems` 对 human/ai/system 的处理路径已存在（:143-169），仅新增"多条历史项"用法 |
| 迁移 CHECK 对脏存量行失败 | UPDATE 先于 ADD CONSTRAINT；迁移事务化（migrate.ts 已 BEGIN/COMMIT per file），失败整体回滚 |
| trace 行使消息列表膨胀（每回复 ~2×rounds 行） | maxToolRounds=6 封顶；新索引 (session, channel, created_at)；分页属后续项 |
| 幂等重放重复插中间轮 | 中间轮仅在 `status:"created"` 事务内插入，`getExistingReplyForUserMessage` 命中即短路 |
| 全链 rename 波及面大（26 个文件含旧词表字面量） | S1 一次机械波收口 + 全量 typecheck/test 门；rg 清零 `persona_agent|assistant_system`（迁移 SQL 与历史文档除外） |
| 回滚 | S1 后：反向迁移（DROP 新 CHECK/列 + sender 值回写）+ git revert；S2 后：revert 代码即可（trace 行留存无害，chat 读路径全部 channel 过滤） |

后续项（不进本方案）：F 静默 `{}` 降级治理（shared.ts:9、responses-shapes.ts:45-58）；消息列表分页；`personaChatToolCallSchema.inputSummary/outputSummary` 松散袋类型化。

## 11. 模块文档同步

各切片随改随更：`packages/contracts/README.md`、`packages/db/README.md`、`packages/deepagent-runtime/README.md`、`apps/worker/README.md`、`apps/api/README.md`、`apps/web/README.md`；`docs/core/architecture/modules/chat.md` 与 `docs/core/contracts/dto_index.md` 的消息形态描述在 finalize 时由主会话按本方案更新（draft 期不动 core 真值）。
