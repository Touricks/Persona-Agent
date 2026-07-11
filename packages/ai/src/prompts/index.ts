// Assembles the ordered provider prompt template registry from one-file-per-prompt modules.
import type { ProviderPromptTemplateEntry } from "../types";
import { personaChatAgentSystemPromptV1 } from "./persona-chat-agent-system.v1";
import { personaChatAgentSystemPromptV2 } from "./persona-chat-agent-system.v2";
import { personaChatSessionSummarizePromptV1 } from "./persona-chat-session-summarize.v1";
import { personaReplyGeneratePromptV1 } from "./persona-reply-generate.v1";
import { personaReplyGeneratePromptV2 } from "./persona-reply-generate.v2";
import { personaReplyGeneratePromptV3 } from "./persona-reply-generate.v3";
import { personaReplyGeneratePromptV4 } from "./persona-reply-generate.v4";
import { profileExtractSectionPromptV1 } from "./profile-extract-section.v1";
import { profileExtractSectionPromptV2 } from "./profile-extract-section.v2";
import { profileMergePatchPromptV1 } from "./profile-merge-patch.v1";
import { profileMergePatchPromptV2 } from "./profile-merge-patch.v2";
import { profileMergePatchPromptV3 } from "./profile-merge-patch.v3";

export const providerPromptTemplates = [
  profileExtractSectionPromptV1,
  profileExtractSectionPromptV2,
  personaReplyGeneratePromptV1,
  personaChatAgentSystemPromptV1,
  personaChatAgentSystemPromptV2,
  personaReplyGeneratePromptV2,
  personaReplyGeneratePromptV3,
  personaReplyGeneratePromptV4,
  profileMergePatchPromptV1,
  profileMergePatchPromptV2,
  profileMergePatchPromptV3,
  personaChatSessionSummarizePromptV1
] as const satisfies readonly ProviderPromptTemplateEntry[];
