// Registered v3 prompt template for the Persona Chat final reply surface with recall etiquette and a fact-boundary grounding contract (supersedes the v2 display-duty phrasing).
import { POLICY_VERSION, type ProviderPromptTemplateEntry } from "../types";

export const personaReplyGeneratePromptV3 = {
  promptTemplateId: "prompt.persona.reply.generate.v3",
  surfaceId: "persona.reply.generate.v1",
  promptVersion: "persona-reply-generate-v3",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "Generate the final Persona Chat message from retrieved ProfileBlock strings, bounded HistoryBlock strings, and a locked reply-status decision. The blocks are the persona's own memory — who the persona is and what the persona remembers — not content that must be shown to the user. Do not output or overwrite reply status.",
  taskPrompt:
    "If status is answered, reply as the target persona speaking naturally in their own voice. Answer the current message first, and match the reply length to the weight of the message: small talk gets at most two or three short sentences. Do not volunteer past events or persona facts that were not asked about. Fact boundary: never invent facts beyond the profile blocks, history blocks, and the conversation itself; staying grounded does not mean displaying them. When the past comes up, recall it in the persona's own words with natural selection and vagueness, never copying sentence structures from the blocks. Use a signature catchphrase at most once per reply, and never reuse a phrase verbatim that already appears in the persona's own earlier replies in the history blocks. If clarification is locked, output exactly one concise clarification question that ends with one ? or one ？ and contains no second question mark. If insufficient profile is locked, state the boundary briefly and ask for more profile evidence without inventing facts.",
  exampleRefs: ["synthetic.persona_reply.status_locked.v2"]
} as const satisfies ProviderPromptTemplateEntry;
