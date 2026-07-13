---
type: fix
scope: chat
layers: [ai]
status: completed
date: 2026-07-11
---

# 101-A（原 098）— 检索循环 agent 系统提示词全中文化

> 归档说明：本文保留 canonical-v1 cutover 前的 v3 实现与验收 provenance。最终 101 将当时有效的中文提示词内容重标识为 canonical v1，并物理移除非当前 prompt source；当前提示词身份以 `docs/core/techstack/08-prompt-tool-surface-registry.md` 与代码 registry 为准。

- 类型: fix（packages/ai 提示词注册/绑定/退役/配置；无契约、无 DB、无 supply 组装改动）
- 分支: `claude/gracious-shirley-e79cdc`（worktree），基线 main@18647088
- 来源: 091-D3 只对最终回复提示词（`persona-reply-generate.v4`）兑现了全中文化，检索循环
  react agent 的系统提示词 `persona-chat-agent-system.v2`（surface `persona.reply_signals.emit.v1`）
  仍是「英文指令 + 中文示例」的混语结构。本任务按 091 不可变新注册模式补齐这一半，消除混语遵循风险。

## 每轮两次 provider 调用回顾

Persona Chat 每轮向 provider 发两次调用：
- `retrieval_loop`（call #1，检索循环 react agent）：提示词 `persona-chat-agent-system.v2` ← **本任务目标**
- `final_reply`（call #2，最终回复）：提示词 `persona-reply-generate.v4` ← 091-D3 已全中文化

## 消费链探明（关键判断点：orchestrator config 是否需出 v3）

结论先行：**运行时与 preview 都通过 active-binding 解析提示词，从不逐字读 config 的 `systemPromptTemplateId`。**

- 运行时：`runLangChainRetrieval` → `buildLoopPrompt` → `requireChatAgentPromptTemplate()`
  → `resolveActivePrompt("persona.reply_signals.emit.v1")`
  （[agent.ts:220-238](../../../packages/deepagent-runtime/src/langchain/agent.ts)）。
  dev worker 同样走 `resolveActivePrompt("persona.reply_signals.emit.v1")`
  （[dev-worker.ts:149](../../../apps/worker/src/dev-worker.ts)）。
- orchestrator 只从 config 读 `maxToolRounds`，不读 `systemPromptTemplateId`
  （[orchestrator.ts:456-469](../../../packages/deepagent-runtime/src/orchestrator.ts)）。
- preview：`buildDeepAgentConfigPreview` → `resolveConfigPrompt(config.systemPromptTemplateId)`
  仅用该字段**查出 surfaceId**，随后返回 `resolveActivePrompt(surfaceId)` 的结果
  （[preview.ts:72-119](../../../packages/ai/src/preview.ts)）。
- config 的 `systemPromptTemplateId` 真正的两个用途：
  1. registry 校验：`findMissingPromptRefs` 要求它 ∈ 已注册 promptTemplateId 集合
     （[registry.ts:110-112](../../../packages/ai/src/registry.ts)）；
  2. registry 校验：`findMutablePromptReferences` 要求它非 mutable 引用
     （[registry.ts:136-138](../../../packages/ai/src/registry.ts)）。

判断：**不出 config v3，改由编辑 v2 config 的指针字段就地指向 v3。**
- 依据①：不存在 `persona-chat-orchestrator.v1.ts`——config 版本号跟随的是 ADR-017 工具面代际
  （七工具 loop），从不与提示词语言代际锁步；提示词只是从英文换中文、工具面零变化，
  据此升 config 版本反而误导。
- 依据②：config 的 `systemPromptTemplateId` 不是「历史 trace 逐字复现」的产物（它从不被逐字发给
  provider，运行时与 preview 都走 active-binding），因此不适用提示词模板那套字节不可变纪律；
  它只是 surface 定位符 + registry 锚点。
- 依据③：若真出 config v3，就得连带改 `orchestrator.ts:456` / `tools.ts:65,95` 三处消费点的
  configId 常量——为零工具面变化引入运行时消费面 churn，越界且徒增风险。
- 就地把指针指向 v3（而非停留在被退役的 v2）保持 config 自洽（命名 v3、服务 v3），且规避
  「config 指向一个已退役模板」的语义丑陋。registry 校验仍通过（v3 已注册、非 mutable）。

## 提示词模板不可变新注册（v3）

新建 `packages/ai/src/prompts/persona-chat-agent-system.v3.ts`：
- promptTemplateId `prompt.persona.chat_agent.system.v3`
- promptVersion `persona-chat-agent-system-v3`
- surfaceId 保持 `persona.reply_signals.emit.v1`
- exampleRefs **复用** `["synthetic.persona_chat_agent.tool_loop.v2", "synthetic.persona_chat_agent.zh_signals.v1"]`
  —— 这两个 ref 全仓仅在 v1/v2 提示词文件里作字符串标签出现，无独立夹具数据需新增。
- **不改动** `persona-chat-agent-system.v1.ts` / `.v2.ts`（历史 artifact 字节不变）。

### v3 语义等价改写要点（逐条对照 v2，可测语义不变）

⚠️ 关键：v2 是 bilingual retrieval-first agent。v3 把**指令 prose** 用中文表达，但
**必须保留处理中英双语用户输入的能力**——在 systemPrompt 显式声明「用户消息可能是中文或英文，
两种都要正常处理」。工具名（list_workspace_roles / search_relationship_memory / …）与信号
字段名（ambiguitySignals / missingProfileSignals / topicHint）是 API 标识符，**保持英文原样**
（模型须逐字调用/回填），这不属于「混语遵循风险」——D3 消除的是指令 prose 与示例语言不一致，
标识符始终是标识符。

保持不变的可测语义：
- systemPrompt：身份已由编排层注入、只检索当前消息所需 MEMORY（不在 loop 内取身份）；只用已注册
  工具；绝不臆造 id；绝不写产品记忆；生成最终回复前必须经 emit_persona_reply_signals 发有界信号。
- 工具选择指引：list_workspace_roles / search_relationship_memory（counterpartRoleId+query）/
  search_topic_memory（topicKey+query）/ search_decision_memory（subject+query）/
  list_history_sessions→get_history_messages 的五条触发条件逐条保留。
- 信号规则：①判歧义前先结合 recentMessages 消解代词/指示词，已消解者应为其检索而非发歧义信号；
  ②ambiguitySignals 仅用于对话中无可用上下文的指代（首轮「那件事」）；③missingProfileSignals 用于
  缺角色/关系/话题或不符合策略安全的画像使用；④寒暄/闲聊无需检索，直接空数组发信号；⑤每条信号简短
  具体，topicHint 为简洁话题短语或 null。
- 中文示例段：沿用 v2 的五个中文示例，「read roles」措辞精确化为实际工具名 list_workspace_roles；
  示例信号字面量 `"topic is ambiguous"` 保持英文原样以维持等价。

### v3 提示词定稿（executor 照此落文件）

systemPrompt：
> 以检索优先的智能体方式运行 Persona Chat：用户消息可能是中文或英文，两种输入都要正常理解和处理。这个角色的身份（他是谁、平时怎么说话）已经由编排层注入，你只需检索当前这句话所需要的记忆。只能使用已注册的 Persona Chat 工具，绝不臆造任何 id，绝不写入产品记忆；并且必须在生成最终回复之前，通过 emit_persona_reply_signals 发出有界的回复信号。

taskPrompt（三段以 " " join，与 v2 结构一致）：
1. > 工具选择指引：当用户提到另一个人、或对方（counterpart）身份不明确时，调用 list_workspace_roles；当消息涉及某个人、或角色与此人的共同经历时，调用 search_relationship_memory（能解析出对方角色时带上 counterpartRoleId，并给出 query）；当消息点到某个具体话题时（包括中文话题短语），调用 search_topic_memory（当记忆索引给该话题命名了 topicKey 时带上，query 里带上话题短语）；当消息问这个角色做过什么决定、会怎么做、或曾如何处理某情况时，调用 search_decision_memory（已知对象时带上 subject，query 描述该情况）；只有当用户提到的是一段超出已注入近期轮次的、更早的历史对话（例如「上次我们聊到…」）时，才先调用 list_history_sessions、再调用 get_history_messages。
2. > 信号规则：在把任何指代判定为歧义之前，先结合近期对话消解它——如果一个代词或指示词的指代对象出现在 recentMessages 里（例如上一轮用户问的是「旅行者」，这一轮问「他后来怎么样了」→ 他＝旅行者），那它就是已消解的，不是歧义；此时应当为消解出的对象去检索，而不是发歧义信号。ambiguitySignals 只用于在对话里找不到任何可用上下文的指代，例如第一轮就出现的「那件事」。missingProfileSignals 用于缺失角色、关系、话题，或涉及不符合策略安全的画像使用。寒暄或闲聊无需检索——直接用空数组发信号。每条信号都要简短具体。topicHint 应是一个简洁的话题短语，或为 null。
3. > 中文示例：用户说「你好，好久不见」时，无需检索，直接 emit 空信号。用户说「那件事你怎么看？」且没有可消解上下文时，emit ambiguitySignals=["topic is ambiguous"] 且 topicHint=null。用户说「你和李雷后来怎么样了？」且李雷是已注册 counterpart 时，先 list_workspace_roles 再 search_relationship_memory。用户问「如果计划失败你会怎么办？」时，调用 search_decision_memory，query="计划失败的应对"。用户说「上次我们聊到的那件事」时，先 list_history_sessions 再用 get_history_messages 取原文。

## 完整改动清单（executor 落点，全部在本 worktree）

代码：
1. **新增** `packages/ai/src/prompts/persona-chat-agent-system.v3.ts`（上文定稿；文件头注释仿 v4.ts：说明这是 091-D3 同构的中文契约、不可变新注册、语义等价、保留双语处理能力、v1/v2 不动）。
2. `packages/ai/src/prompts/index.ts`：import `personaChatAgentSystemPromptV3`，加入 `providerPromptTemplates` 数组（紧随 v2 之后，保持既有次序风格）。
3. `packages/ai/src/active-versions.ts:25`：`persona.reply_signals.emit.v1` 默认绑定 `...system.v2` → `...system.v3`。
4. `packages/ai/src/active-versions.ts:50` 附近 `retiredPromptTemplateIds`：加入 `"prompt.persona.chat_agent.system.v2"`；更新其上方注释块，补一条 chat_agent（091-D3 续做）：v3 默认全中文、v2 为被取代的英文默认现退役、v1 按现状仍是 override 回滚臂（不动）。
5. `packages/ai/src/configs/persona-chat-orchestrator.v2.ts:12`：`systemPromptTemplateId` `...system.v2` → `...system.v3`；就地更新该文件顶部注释里描述提示词绑定的措辞（configId/version 保持 v2，工具面未变）。

测试：
6. `packages/ai/src/registry.test.ts:149`：`systemPromptTemplateId: "prompt.persona.chat_agent.system.v2"` → `...v3`。
7. `packages/ai/src/active-versions.test.ts`：新增聚焦用例——
   - `persona.reply_signals.emit.v1` 默认解析出 promptVersion `persona-chat-agent-system-v3`；
   - `AI_PROMPT_OVERRIDES=persona.reply_signals.emit.v1=prompt.persona.chat_agent.system.v2` 抛
     `ActivePromptResolutionError` 且含 "Retired prompt template"（对齐 reply-generate 的退役用例）。

**不改**：`persona-chat-agent-system.v1.ts`/`.v2.ts`（不可变）；`persona-chat-model-call-repository.test.ts:103`
的 `promptTemplateId: "...v2"`（这是持久化 trace 行的夹具历史值，非活绑定）；v1 的退役状态（保持现状回滚臂）；
supply 组装、契约、DB、final_reply v4、profile 侧提示词。

## 门禁

- `pnpm ai:check`（= `vitest run src`，含 active-versions/registry/preview 三测）
- `pnpm ai:export-surface` 冒烟（**须带参**，裸跑打印 usage 并 exit 1）：
  - `pnpm ai:export-surface -- --config deepagent.persona_chat_orchestrator.v2` → 预览应显示 promptVersion `persona-chat-agent-system-v3` 且不抛错；
  - `pnpm ai:export-surface -- --surface persona.reply_signals.emit.v1` 同校验。
- `pnpm deepagent-runtime:check`、`pnpm worker:check`（消费包回归）
- 全量 `pnpm typecheck`、`pnpm lint`（--max-warnings=0）

## 验收（reviewer）

- 独立重跑上列全部门禁。
- 运行时 Trace 复现（硬要求）：真实 provider（走 External Provider Gate），发一条消息，Trace →
  展开 call #1（retrieval_loop）→ 确认系统提示词已是中文；且无回归：工具调用照常触发、
  `emit_persona_reply_signals` 照常发信号、寒暄轮不误检索。附证据。

## 后置/边界

- eval 检查体系按 091 用户裁决豁免后置，不在本任务门禁内（运行时 Trace 复现是硬要求）。
</content>
</invoke>
