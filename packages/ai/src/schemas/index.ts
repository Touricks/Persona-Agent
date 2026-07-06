// Assembles the ordered provider response schema registry from per-domain schema modules.
import type { ProviderResponseSchemaEntry } from "../types";
import { agentChatImportSchemas } from "./agent-chat-import";
import { chatHistorySchemas } from "./chat-history";
import { chatSessionSummarizeSchemas } from "./chat-session-summarize";
import { personaHeadUpdateSchemas, personaVersionSaveSchemas } from "./persona-version";
import { personaReplySchemas } from "./persona-reply";
import { profileExtractSectionSchemas } from "./profile-extract-section";
import { profileMergeSchemas } from "./profile-merge";
import { profileReadSchemas } from "./profile-read";
import { replySignalsSchemas } from "./reply-signals";
import { replyStatusSchemas } from "./reply-status";
import { sourceWorkflowSchemas, workflowTraceWriteSchemas } from "./source-workflow";

export const providerResponseSchemas = [
  ...profileExtractSectionSchemas,
  ...profileMergeSchemas,
  ...personaVersionSaveSchemas,
  ...profileReadSchemas,
  ...chatHistorySchemas,
  ...replyStatusSchemas,
  ...replySignalsSchemas,
  ...personaReplySchemas,
  ...sourceWorkflowSchemas,
  ...personaHeadUpdateSchemas,
  ...workflowTraceWriteSchemas,
  ...agentChatImportSchemas,
  ...chatSessionSummarizeSchemas
] as const satisfies readonly ProviderResponseSchemaEntry[];
