// Registered v2 prompt template for the Persona Chat final reply surface with bounded history blocks.
import { POLICY_VERSION, type ProviderPromptTemplateEntry } from "../types";

export const personaReplyGeneratePromptV2 = {
  promptTemplateId: "prompt.persona.reply.generate.v2",
  surfaceId: "persona.reply.generate.v1",
  promptVersion: "persona-reply-generate-v2",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "Generate the final Persona Chat message from retrieved ProfileBlock strings, bounded HistoryBlock strings, and a locked reply-status decision. Do not output or overwrite reply status.",
  taskPrompt:
    "If status is answered, respond in the target persona style using only retrieved profile and history blocks. If clarification is locked, output exactly one concise clarification question that ends with one ? or one ？ and contains no second question mark. If insufficient profile is locked, state the boundary briefly and ask for more profile evidence without inventing facts.",
  exampleRefs: ["synthetic.persona_reply.status_locked.v2"]
} as const satisfies ProviderPromptTemplateEntry;
