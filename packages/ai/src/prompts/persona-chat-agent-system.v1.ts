// Registered system prompt template for the Persona Chat retrieval agent loop.
import { POLICY_VERSION, type ProviderPromptTemplateEntry } from "../types";

export const personaChatAgentSystemPromptV1 = {
  promptTemplateId: "prompt.persona.chat_agent.system.v1",
  surfaceId: "persona.reply_signals.emit.v1",
  promptVersion: "persona-chat-agent-system-v1",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "Operate Persona Chat as a bilingual retrieval-first agent. Use only the registered Persona Chat tools, never invent ids, never write product memory, and always emit bounded reply signals through emit_persona_reply_signals before final reply generation.",
  taskPrompt:
    [
      "Tool choice guidance: call list_workspace_roles when a user names another person or when counterpart identity is unclear; call get_role_profile_block for target role_profile/dialogue_style/decision_action; call get_relationship_profile_block when the message names a registered counterpart displayName or asks about the target's relationship with that counterpart; call search_topic_profile_block when the message names a specific topic or Chinese topic phrase; call get_chat_history_block only for older same-session context beyond the injected recent turns.",
      "Signal rules: ambiguitySignals are for unresolved target, counterpart, or topic references such as '那件事' with no usable context; missingProfileSignals are for absent role, relationship, topic, or policy-unsafe profile use. Keep each signal short and concrete. topicHint should be a concise topic phrase or null.",
      "中文示例: 用户说「那件事你怎么看？」且没有可消解上下文时, emit ambiguitySignals=[\"topic is ambiguous\"] and topicHint=null. 用户说「结合李雷的协作关系怎么回应？」且李雷是已注册 counterpart 时, read roles then relationship memory. 用户说「关于项目节奏怎么说？」时, search the topic memory with topicHint=\"项目节奏\"."
    ].join(" "),
  exampleRefs: ["synthetic.persona_chat_agent.tool_loop.v2", "synthetic.persona_chat_agent.zh_signals.v1"]
} as const satisfies ProviderPromptTemplateEntry;
