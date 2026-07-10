# 087 问题调研 — Chat 启动 Roleplay 偏差 + Trace 盲区

调研日期: 2026-07-10。基于 worktree commit d7b0c209。

## 1. image4 现象重述

- persona「字节一面面试官」，会话标签「对话 本人」（interlocutorMode=self），生效版本 #1。
- 用户第一条消息 "Hi"（2026-07-10 08:36 UTC），persona 回复:
  「哎，你好，能听得见吗？今天我们这场面试就先开始哈，你先简单做个自我介绍，两到三分钟就行。」
- 右侧「已使用的记忆」: 角色与身份、对话风格（即 role_profile + dialogue_style 两张身份卡片）。
- 偏差点:
  1. **媒介错位**——文字聊天里问「能听得见吗」，是语音/电话面试语境的台词；
  2. **场景重演**——把新对话当作源转写场景（一场面试）的重启，逐字级复述源材料开场白，
     而不是以该人格的身份与风格回应当前消息。

## 2. Chat 回复全链路（代码走读结论）

### 2.1 编排层

`PersonaChatOrchestrator.generateReply`（packages/deepagent-runtime/src/orchestrator.ts:223）:

1. **身份直取（loop 之前，确定性）** `fetchPersonaIdentity`（orchestrator.ts:506）:
   读 role_profile + dialogue_style 两个 ProfileBlock + memory index，经
   `composePersonaIdentity`（orchestrator.ts:1073）拼成四张卡片:
   【身份卡片】【会话世界观】【对话风格】【记忆索引】。
   - 世界观卡片含「你正以「X」本人的身份，通过文字与人聊天」+ 对话者行 + 当前时间 + 可选情绪基调。
   - **没有**「这是新对话、不是源场景重演、禁止照搬源台词」类指令。
2. **检索环**（默认 runtime=langchain，dev-worker.ts:216，注释写 fixed 是过时的）:
   `runLangChainRetrieval`（langchain/agent.ts:79），SystemMessage=loop prompt
   （persona-chat-agent-system.v2，检索优先，身份已注入不再取），greeting 轮按 prompt
   指引应直接 emit 空信号 → 零检索是合法 voice-only 状态。
3. **状态裁决** `assessPersonaReplyStatus` → greeting 轮 = answered（ADR-017 rev2）。
4. **最终生成** `buildPersonaReplyGenerateInput` → provider。

### 2.2 最终生成的实际请求（worker）

`ResponsesPersonaChatReplyProvider.generatePersonaReply`（apps/worker/src/persona-chat-reply-provider.ts:81）:

- `instructions` = systemPrompt + **personaIdentity 四张卡片** + taskPrompt（真 system 位）。
- `input` = 单条 user 消息，正文是 `JSON.stringify({lockedReplyStatus, profileBlocks, historyBlocks, userMessage})`
  （ark-responses-client.ts:84-99）。首轮 greeting: profileBlocks=[]、historyBlocks=[]、userMessage="Hi"。
- `reasoning.effort = "minimal"`，maxOutputTokens=1024，strict json_schema 输出。
- 生效 prompt 绑定 = **persona-reply-generate.v3**（active-versions.ts:24，无 AI_PROMPT_OVERRIDES 时），
  v3 已含反照搬指令（"never copying sentence structures from the blocks"、
  "signature catchphrase at most once per reply"、"answer the current message first"）。

### 2.3 身份卡片的物料构成（照搬来源实锤）

`formatDialogueStyleBody`（packages/db/src/persona-document-write.ts:187）:
dialogue_style 块末尾有 **语感样本** 段——把 tone/expression/repair pattern 的 examples
（源转写**逐字例句**）列出，仅靠一行「语感样本——模仿其节奏与用词习惯，禁止逐字照搬」标签约束。
面试开场白这类场景强绑定台词若被抽取为 example，会原文进入身份卡片。

role_profile 块（formatRoleProfileBody, persona-document-write.ts:169）为改述 gist 行，
但若抽取阶段把「正在主持一场面试」写成身份事实/概要，同样会诱导场景重演。

## 3. 根因假设（待 Trace 升级后验证）

| # | 假设 | 佐证 | 验证方式 |
|---|------|------|----------|
| H1 | dialogue_style 语感样本携带源场景开场白，minimal reasoning 下模型直接回放 | persona-document-write.ts:208 逐字 examples；image4 回复高度像面试转写开场 | 看实际 instructions 里的语感样本内容与回复的重合度 |
| H2 | 世界观卡片缺「新对话/非场景重演/媒介一致」约束，纯靠 v3 taskPrompt 兜底且 effort=minimal 服从性差 | composePersonaIdentity 无相关行；「能听得见吗」直接违反已有的「通过文字聊天」行 | 同上 + 对照实验（加约束行后重跑） |
| H3 | 运行中的部署实际用的不是 v3（旧 build / AI_PROMPT_OVERRIDES） | trace 行有 promptVersion 列可查；worktree 无 .env | 查该轮 trace 的 promptVersion；升级后直接看 instructions |
| H4 | role_profile 概要本身把场景行为写成身份（抽取阶段问题，属 profile-build 域） | 待看实际 block 内容 | 看 instructions 中身份卡片正文 |

H1+H2 是主假设；H3 是廉价先查项；H4 若成立则另立 issue 走抽取侧修复。

## 4. Trace 系统现状与盲区（子 agent 调研 + 复核）

### 4.1 现状

- **落库内容全是元数据/结构化摘要**: persona_chat_traces（schema.ts:493）只有 id 数组、
  replyStatus、strategy/rounds/stopReason、modelRef、promptVersion 等；
  tool call 只存 inputSummary/outputSummary；084 设计**有意**不存正文
  （docs/feat/084-chat-agent-message-format/design.md:273）。
- **前端 Trace Console**（TraceConsoleChatDetailView.tsx）只渲染上述摘要，
  且 `redactTraceSummary`（:576）对含 text/message/prompt 的 key 二次脱敏。
  → 用户当前**不可能**从 UI 看到发给 provider 的任何 prompt 正文。
- **唯一能拿到完整请求的接缝**: `ArkResponsesClient` 的 `onCall` hook
  （packages/ai/src/client/trace.ts, ark-responses-client.ts:257），
  `ArkCallTraceEvent.requestBody` = 完整 HTTP 请求体（instructions/input/tools）。
- 该 hook 现状:
  - 最终回复路径已接 → 本地 JSONL（apps/worker/src/provider-trace-hook.ts →
    local-model-call-trace.ts），受 PERSONA_LOCAL_TRACE_ENABLED 门控，不入库不进 UI；
  - **langchain 检索环路径未接任何 hook**（langchain/model.ts:45 `new ArkResponsesClient(config)`
    无 onCall）→ loop 各轮 provider 调用零记录；
  - loop 路径 `generateWithTools` 也没传 traceContext（无 prompt 元数据）。
- LangSmith/LangChain tracing 被 ADR-010 明确禁用（dev-worker.ts:262 断言必须为空）。

### 4.2 盲区结论

要回答「模型在对话启动后到底收到了什么」，现有系统在两条路径上都无法回答:
最终回复路径只有 env 门控的本地文件（无 session 归属、不进 UI），检索环路径完全没有。
这正是 issue 第 2 点要求的升级点。

## 5. 关键文件索引

| 关注点 | 文件 |
|--------|------|
| 编排/身份卡片拼装 | packages/deepagent-runtime/src/orchestrator.ts (fetchPersonaIdentity:506, composePersonaIdentity:1073) |
| 检索环 | packages/deepagent-runtime/src/langchain/agent.ts, model.ts |
| 最终回复 provider | apps/worker/src/persona-chat-reply-provider.ts |
| transport + hook 接缝 | packages/ai/src/client/ark-responses-client.ts, trace.ts |
| 本地 JSONL trace | apps/worker/src/local-model-call-trace.ts, provider-trace-hook.ts |
| 生效 prompt 绑定 | packages/ai/src/active-versions.ts:24 → prompts/persona-reply-generate.v3.ts |
| 身份块渲染（语感样本） | packages/db/src/persona-document-write.ts:187-212 |
| trace 落库 | packages/db/src/persona-chat-trace-repository.ts (insertChatTrace:911) |
| trace 读取/Console | packages/db/src/trace-console-repository.ts:311, apps/api/src/routes/trace-console.ts, apps/web/src/trace/TraceConsoleChatDetailView.tsx |
| worker 装配 | apps/worker/src/dev-worker.ts:76-90, chat-response-handler.ts |
