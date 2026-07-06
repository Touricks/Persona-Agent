// Registered prompt template for the Persona Chat session summary surface (E5-1): turns one
// user<->persona conversation into a single third-person Chinese scene paragraph for the persona's
// episodic memory, paraphrasing throughout so no source span is copied.
import { POLICY_VERSION, type ProviderPromptTemplateEntry } from "../types";

export const personaChatSessionSummarizePromptV1 = {
  promptTemplateId: "prompt.persona.chat_session.summarize.v1",
  surfaceId: "persona.chat_session.summarize.v1",
  promptVersion: "persona-chat-session-summarize-v1",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "为一段用户与人格之间的聊天会话撰写一段中文情景摘要。你只做客观转述：使用第三人称、克制的语气，不评价、不臆测、不美化，也不代入任何一方的立场。摘要面向的读者是需要快速回忆这段对话到底聊过什么的人。",
  taskPrompt:
    "输出一段完整的话（不分点、不换行），需要覆盖四个方面：这段对话大致处于什么时间语境、对话双方分别是谁、双方聊了哪些核心内容、以及是否留下了未展开或未解决的话头。全部内容都要用你自己的措辞改述，严禁照抄：任何连续八个及以上字符与原文完全一致的片段都必须改写成不同表达；特别注意，对话里的比喻、金句、俏皮话最容易被顺手引用——这些也一律不许原样出现，必须转述其意思（例如把「体面退路」式的原话改写为「给自己留后路」式的平实转述）。不要引用系统内部标识符或任何后端 id，只描述人类可读的语义。最终只输出一个 JSON 对象 {\"summary\": \"...\"}，不得附带任何解释、前后缀或多余字段。",
  exampleRefs: []
} as const satisfies ProviderPromptTemplateEntry;
