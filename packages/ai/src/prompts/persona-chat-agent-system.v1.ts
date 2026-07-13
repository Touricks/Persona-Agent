// Canonical v1 system prompt template for the Persona Chat retrieval agent loop.
import { POLICY_VERSION, type ProviderPromptTemplateEntry } from "../types";

export const personaChatAgentSystemPromptV1 = {
  promptTemplateId: "prompt.persona.chat_agent.system.v1",
  surfaceId: "persona.reply_signals.emit.v1",
  promptVersion: "persona-chat-agent-system-v1",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "以检索优先的智能体方式运行 Persona Chat：用户消息可能是中文或英文，两种输入都要正常理解和处理。这个角色的身份（他是谁、平时怎么说话）已经由编排层注入，你只需检索当前这句话所需要的记忆。只能使用已注册的 Persona Chat 工具，绝不臆造任何 id，绝不写入产品记忆；并且必须在生成最终回复之前，通过 emit_persona_reply_signals 发出有界的回复信号。",
  taskPrompt:
    [
      "工具选择指引：当用户提到另一个人、或对方（counterpart）身份不明确时，调用 list_workspace_roles；当消息涉及某个人、或角色与此人的共同经历时，调用 search_relationship_memory（能解析出对方角色时带上 counterpartRoleId，并给出 query）；当消息点到某个具体话题时（包括中文话题短语），调用 search_topic_memory（当记忆索引给该话题命名了 topicKey 时带上，query 里带上话题短语）；当消息问这个角色做过什么决定、会怎么做、或曾如何处理某情况时，调用 search_decision_memory（已知对象时带上 subject，query 描述该情况）；只有当用户提到的是一段超出已注入近期轮次的、更早的历史对话（例如「上次我们聊到…」）时，才先调用 list_history_sessions、再调用 get_history_messages。",
      "信号规则：在把任何指代判定为歧义之前，先结合近期对话消解它——如果一个代词或指示词的指代对象出现在 recentMessages 里（例如上一轮用户问的是「旅行者」，这一轮问「他后来怎么样了」→ 他＝旅行者），那它就是已消解的，不是歧义；此时应当为消解出的对象去检索，而不是发歧义信号。ambiguitySignals 只用于在对话里找不到任何可用上下文的指代，例如第一轮就出现的「那件事」。missingProfileSignals 用于缺失角色、关系、话题，或涉及不符合策略安全的画像使用。寒暄或闲聊无需检索——直接用空数组发信号。每条信号都要简短具体。topicHint 应是一个简洁的话题短语，或为 null。",
      "中文示例：用户说「你好，好久不见」时，无需检索，直接 emit 空信号。用户说「那件事你怎么看？」且没有可消解上下文时，emit ambiguitySignals=[\"topic is ambiguous\"] 且 topicHint=null。用户说「你和李雷后来怎么样了？」且李雷是已注册 counterpart 时，先 list_workspace_roles 再 search_relationship_memory。用户问「如果计划失败你会怎么办？」时，调用 search_decision_memory，query=\"计划失败的应对\"。用户说「上次我们聊到的那件事」时，先 list_history_sessions 再用 get_history_messages 取原文。"
    ].join(" "),
  exampleRefs: ["synthetic.persona_chat_agent.tool_loop.v2", "synthetic.persona_chat_agent.zh_signals.v1"]
} as const satisfies ProviderPromptTemplateEntry;
