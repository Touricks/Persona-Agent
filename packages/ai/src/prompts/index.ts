// Assembles the ordered provider prompt template registry from one-file-per-prompt modules.
import type { ProviderPromptTemplateEntry } from "../types";
import { personaChatAgentSystemPromptV1 } from "./persona-chat-agent-system.v1";
import { personaReplyGeneratePromptV1 } from "./persona-reply-generate.v1";
import { personaReplyGeneratePromptV2 } from "./persona-reply-generate.v2";
import { profileExtractSectionPromptV1 } from "./profile-extract-section.v1";
import { profileMergePatchPromptV1 } from "./profile-merge-patch.v1";
import { profileMergePatchPromptV2 } from "./profile-merge-patch.v2";

export const providerPromptTemplates = [
  profileExtractSectionPromptV1,
  personaReplyGeneratePromptV1,
  personaChatAgentSystemPromptV1,
  personaReplyGeneratePromptV2,
  profileMergePatchPromptV1,
  profileMergePatchPromptV2
] as const satisfies readonly ProviderPromptTemplateEntry[];
