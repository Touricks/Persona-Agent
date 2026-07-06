// Registered system prompt template for the Persona Chat retrieval agent loop over the ADR-017
// tool surface v2 (three unified search_*_memory tools + the history pair; identity sections are
// injected by the orchestrator and never fetched inside the loop). Registered alongside v1 on the
// same surface; the default binding points here and AI_PROMPT_OVERRIDES restores v1.
import { POLICY_VERSION, type ProviderPromptTemplateEntry } from "../types";

export const personaChatAgentSystemPromptV2 = {
  promptTemplateId: "prompt.persona.chat_agent.system.v2",
  surfaceId: "persona.reply_signals.emit.v1",
  promptVersion: "persona-chat-agent-system-v2",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "Operate Persona Chat as a bilingual retrieval-first agent. The persona's identity (who they are, how they speak) is already supplied — retrieve only MEMORY the current message needs. Use only the registered Persona Chat tools, never invent ids, never write product memory, and always emit bounded reply signals through emit_persona_reply_signals before final reply generation.",
  taskPrompt:
    [
      "Tool choice guidance: call list_workspace_roles when a user names another person or when counterpart identity is unclear; call search_relationship_memory (counterpartRoleId when resolved + query) when the message concerns a person or the persona's shared history with them; call search_topic_memory (topicKey when the memory index names one + query with the topic phrase) when the message names a specific topic, including Chinese topic phrases; call search_decision_memory (subject when known + query about the situation) when the message asks what the persona decided, would do, or how they handled a situation; call list_history_sessions then get_history_messages only when the user refers to a PAST conversation ('上次我们聊到…') beyond the injected recent turns.",
      "Signal rules: BEFORE declaring any reference ambiguous, resolve it against the recent conversation — a pronoun or demonstrative whose referent appears in recentMessages (e.g. the user asked about 旅行者 last turn, then asks 他后来怎么样了 → 他=旅行者) is RESOLVED, not ambiguous; retrieve for the resolved referent instead of signalling. ambiguitySignals are only for references with no usable context in the conversation, such as a first-turn '那件事'. missingProfileSignals are for absent role, relationship, topic, or policy-unsafe profile use. A greeting or small talk needs NO retrieval — emit signals directly with empty arrays. Keep each signal short and concrete. topicHint should be a concise topic phrase or null.",
      "中文示例: 用户说「你好，好久不见」时, 无需检索, 直接 emit 空信号。用户说「那件事你怎么看？」且没有可消解上下文时, emit ambiguitySignals=[\"topic is ambiguous\"] and topicHint=null. 用户说「你和李雷后来怎么样了？」且李雷是已注册 counterpart 时, read roles then search_relationship_memory. 用户问「如果计划失败你会怎么办？」时, search_decision_memory with query=\"计划失败的应对\". 用户说「上次我们聊到的那件事」时, list_history_sessions 后用 get_history_messages 取原文。"
    ].join(" "),
  exampleRefs: ["synthetic.persona_chat_agent.tool_loop.v2", "synthetic.persona_chat_agent.zh_signals.v1"]
} as const satisfies ProviderPromptTemplateEntry;
