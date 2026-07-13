// Persona Chat, reply-status, and chat transcript DTO schemas for PersonaMemory v10.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  personaReplyStatusSchema,
  profileSectionSchema,
  sourceRetentionPolicySchema,
  strictContractObject
} from "./core";
import { sourceDocumentSchema, speakerRoleBindingSchema } from "./source-role";
import { startProfileBuildResponseSchema } from "./profile-build";
import { profilePreviewTargetRoleSchema } from "./profile-preview";

export const profileBlockSchema = strictContractObject({
  blockId: idStringSchema,
  workspaceId: idStringSchema,
  roleId: idStringSchema,
  personaCommitId: idStringSchema,
  section: profileSectionSchema,
  content: z.string().min(1)
});

// ADR-017 v2: decision_action left the direct-read section enum — the orchestrator direct-fetch
// covers only the two Voice-Core identity sections; decision memory is served by
// search_decision_memory over per-record blocks.
export const roleProfileBlockSectionSchema = z.enum(["role_profile", "dialogue_style"]);

export const listWorkspaceRolesToolInputSchema = strictContractObject({
  workspaceId: idStringSchema
});

// Orchestrator-side direct read input (NOT a loop tool since ADR-017 v2); kept as the repository
// contract for the Voice-Core deterministic fetch.
export const getRoleProfileBlockInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  roleId: idStringSchema,
  personaCommitId: idStringSchema.optional(),
  section: roleProfileBlockSectionSchema
});

// ADR-017 v2 unified search-tool inputs: optional object key + mandatory query
// (search_*_memory({对象键?, query})); output keeps the single {profileBlock} convention.
export const searchRelationshipMemoryInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  roleId: idStringSchema,
  personaCommitId: idStringSchema.optional(),
  counterpartRoleId: idStringSchema.optional(),
  query: z.string().min(1)
});

export const searchTopicMemoryInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  roleId: idStringSchema,
  personaCommitId: idStringSchema.optional(),
  topicKey: z.string().min(1).optional(),
  query: z.string().min(1)
});

export const searchDecisionMemoryInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  roleId: idStringSchema,
  personaCommitId: idStringSchema.optional(),
  subject: z.string().min(1).optional(),
  query: z.string().min(1)
});

// History episode headers for the target persona (excluding the current session, enforced by the
// runtime context); summary stays optional from E3 on — only E5 import/沉淀 flows ever fill it.
export const listHistorySessionsInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  targetRoleId: idStringSchema
});

export const getHistoryMessagesInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  beforeMessageId: idStringSchema.optional(),
  limit: z.number().int().positive().max(50).optional()
});

// Backend-owned retrieval telemetry for the search tools (ADR-018/E4): present ONLY when the
// repository ran with the RAG searcher attached (PERSONA_CHAT_RAG=on) so the off state stays
// byte-identical to E3. Never shown to the model — runtimes copy it into tool-call trace rows.
export const profileReadRetrievalMetaSchema = strictContractObject({
  strategy: z.enum(["rag", "degraded"]),
  query: z.string().min(1),
  hits: z.array(
    strictContractObject({
      refId: z.string().min(1),
      score: z.number()
    })
  ),
  embeddingEndpointId: z.string().min(1).optional(),
  fallbackReason: z.string().min(1).optional()
});

export const profileReadToolOutputSchema = strictContractObject({
  profileBlock: z.string().min(1),
  retrievalMeta: profileReadRetrievalMetaSchema.optional()
});

export const replyStatusReasonCodeSchema = z.enum([
  "ok_profile_context",
  "ambiguous_target_role",
  "ambiguous_counterpart",
  "ambiguous_topic",
  "missing_role_profile",
  "missing_relationship_memory",
  "missing_topic_memory",
  "policy_blocked_from_profile_use"
]);

export const replyStatusDecisionSchema = strictContractObject({
  status: personaReplyStatusSchema,
  reasonCode: replyStatusReasonCodeSchema,
  signalSource: z.enum(["model", "regex_fallback"]),
  profileBlockIds: z.array(idStringSchema),
  clarificationSlot: z.enum(["target_role", "counterpart_role", "topic"]).optional(),
  shortBoundaryNote: z.string().min(1).optional(),
  emptySections: z.array(profileSectionSchema).optional()
});

export const personaReplySignalsSchema = strictContractObject({
  ambiguitySignals: z.array(z.string().trim().min(1).max(240)).max(10),
  missingProfileSignals: z.array(z.string().trim().min(1).max(240)).max(10),
  topicHint: z.string().trim().min(1).max(120).nullable()
});

export const assessPersonaReplyStatusInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  userMessageId: idStringSchema,
  resolvedRoleIds: z.array(idStringSchema),
  retrievedProfileBlockIds: z.array(idStringSchema),
  questionOrMessage: z.string().min(1),
  ambiguitySignals: z.array(z.string().min(1)),
  missingProfileSignals: z.array(z.string().min(1)),
  emptySections: z.array(profileSectionSchema).optional()
});

export const personaReplyGenerateInputSchema = strictContractObject({
  lockedReplyStatus: personaReplyStatusSchema,
  profileBlocks: z.array(z.string().min(1)),
  historyBlocks: z.array(z.string().min(1)).max(20).default([]),
  userMessage: z.string().min(1),
  // ADR-017 Voice-Core: the always-on identity supply (identity card + session worldview card +
  // memory index card, rendered as one NL string). Deterministically fetched by the orchestrator
  // before the retrieval loop; the provider moves it into the system position (instructions), so it
  // never mixes with the evidence-position profileBlocks. It remains optional at the request
  // boundary for callers that do not yet have identity material; prompt lineage does not select it.
  personaIdentity: z.string().min(1).optional()
});

export const personaChatFinalOutputSchema = strictContractObject({
  messageText: z.string().min(1),
  optionalActionHint: z.enum(["ask_user_to_clarify", "suggest_more_conversation_import"]).optional()
});

export const personaChatSessionStatusSchema = z.enum(["active", "archived", "imported", "deleted"]);

export const personaChatSessionSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  personaAgentId: idStringSchema,
  targetRoleId: idStringSchema,
  defaultCommitId: idStringSchema.optional(),
  status: personaChatSessionStatusSchema,
  title: z.string().min(1).optional(),
  // E5 (ADR-003 A3): situational summary, present only after an explicit import/沉淀 action.
  summary: z.string().min(1).optional(),
  // E6 pre-provisioned identity fields (E5 exposes stored defaults, zero business logic).
  interlocutorMode: z.enum(["self", "roleplay"]).optional(),
  counterpartRoleId: idStringSchema.optional(),
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

// D1: the single sender vocabulary for the whole chain (LangChain human/ai/tool/system maps to it
// via the message-bridge table; provider wire roles stay confined to the model.ts adapter).
export const personaChatSenderSchema = z.enum(["user", "assistant", "system", "tool"]);

// D2: visibility is channel-owned, never role-owned. chat = user-visible conversation;
// trace = retrieval-loop intermediate turns. Chat-stream presentation splits by sender (D2
// 修订版): assistant+trace stays fully hidden; tool+trace renders as localized activity chips
// ("已搜索xxx记忆"); trace views render all trace rows in full.
export const personaChatChannelSchema = z.enum(["chat", "trace"]);

// D5 tool taxonomy (moved above the message union so the content schema can reference it; the trace
// audit-table DTO personaChatToolCallSchema below reuses the same enum).
export const personaChatToolKindSchema = z.enum(["profile_read", "reply_status", "workflow_control", "trace"]);

// Unified internal tool-call id name (problem-survey direction B, load-bearing for ToolMessage
// reconstruction). Wire names call_id/callId may only appear inside the F4/F5 adapters.
export const personaChatToolCallRefSchema = strictContractObject({
  toolCallId: z.string().min(1),
  toolName: z.string().min(1),
  args: z.record(z.string(), z.unknown())
});

// D5: structured, typed summary core for tool_result rows. NO rendered UI text and NO raw profile
// block bodies live here (UI renders via t(); block bodies stay in persona_profile_blocks).
// retrievalMeta (RAG telemetry) is deliberately absent: message rows project into model input,
// and retrievalMeta is backend-owned, never model-visible (it stays on persona_chat_tool_calls).
export const personaChatToolResultSummarySchema = strictContractObject({
  section: z.string().min(1).optional(),
  query: z.string().min(1).optional(),
  profileBlockIds: z.array(z.string().min(1)).default([]),
  outputLength: z.number().int().nonnegative().optional(),
  emptySection: z.boolean().optional(),
  error: z.string().min(1).optional()
});

// D5: text evolves into a content union. kind=text keeps today's shape; tool_use is the
// assistant turn that requested tools; tool_result is one tool's structured outcome.
export const personaChatMessageContentSchema = z.discriminatedUnion("kind", [
  strictContractObject({ kind: z.literal("text"), text: z.string().min(1) }),
  strictContractObject({
    kind: z.literal("tool_use"),
    text: z.string().optional(), // assistant may emit thinking text alongside tool calls
    toolCalls: z.array(personaChatToolCallRefSchema).min(1)
  }),
  strictContractObject({
    kind: z.literal("tool_result"),
    toolCallId: z.string().min(1),
    toolName: z.string().min(1),
    toolKind: personaChatToolKindSchema,
    status: z.enum(["succeeded", "rejected", "failed"]),
    summary: personaChatToolResultSummarySchema
  })
]);

export const personaChatMessageSchema = strictContractObject({
  id: idStringSchema,
  sessionId: idStringSchema,
  sender: personaChatSenderSchema,
  channel: personaChatChannelSchema,
  content: personaChatMessageContentSchema,
  replyStatus: personaReplyStatusSchema.optional(),
  createdAt: isoDateTimeStringSchema
}).superRefine((message, ctx) => {
  // Cross-field invariants (mirrored by DB CHECKs, §3):
  if (message.content.kind === "tool_result" && message.sender !== "tool") {
    ctx.addIssue({ code: "custom", message: "tool_result content requires sender 'tool'." });
  }
  if (message.content.kind === "tool_use" && message.sender !== "assistant") {
    ctx.addIssue({ code: "custom", message: "tool_use content requires sender 'assistant'." });
  }
  if (message.sender === "tool" && message.channel !== "trace") {
    ctx.addIssue({ code: "custom", message: "tool messages are trace-channel only." });
  }
  if (message.replyStatus !== undefined && !(message.sender === "assistant" && message.channel === "chat")) {
    ctx.addIssue({ code: "custom", message: "replyStatus belongs to assistant chat replies only." });
  }
});

// Convenience text projection for consumers that only want display/summary text.
export function personaChatMessageText(message: PersonaChatMessage): string | undefined {
  return message.content.kind === "tool_result" ? undefined : message.content.text;
}

export const personaChatSessionListResponseSchema = strictContractObject({
  sessions: z.array(personaChatSessionSchema)
});

export const personaChatSessionDetailResponseSchema = strictContractObject({
  session: personaChatSessionSchema,
  // E6: resolved counterpart identity for the C2 worldview line and roleplay directed supply.
  counterpartRole: strictContractObject({
    id: idStringSchema,
    displayName: z.string().min(1)
  }).optional(),
  targetRole: profilePreviewTargetRoleSchema,
  defaultCommitId: idStringSchema.optional(),
  activeCommitNumber: z.number().int().positive().optional(),
  activeCommitCreatedAt: isoDateTimeStringSchema.optional()
});

export const personaChatMessageListResponseSchema = strictContractObject({
  messages: z.array(personaChatMessageSchema)
});

export const sendPersonaChatMessageRequestSchema = strictContractObject({
  messageText: z.string().trim().min(1).max(4000)
});

export const personaChatResponseStatusSchema = strictContractObject({
  sessionId: idStringSchema,
  userMessageId: idStringSchema,
  status: z.enum(["pending", "completed", "failed"]),
  personaMessageId: idStringSchema.optional(),
  traceId: idStringSchema.optional(),
  failureCode: z.string().min(1).optional()
});

// S3 clean-cutover business read. This is deliberately not a legacy Trace envelope: the chat page
// receives only reply state plus the derived memory-domain labels it needs for its own UI, never
// model request/response data, provider traces, tool arguments, or a Trace URL.
export const personaChatMessageContextResponseSchema = strictContractObject({
  sessionId: idStringSchema,
  userMessageId: idStringSchema,
  responseStatus: personaChatResponseStatusSchema,
  memorySections: z.array(profileSectionSchema)
});

export const personaChatOutboxSummarySchema = strictContractObject({
  id: idStringSchema,
  queueName: z.literal("chat-response"),
  jobName: z.literal("generate_persona_chat_reply"),
  jobId: idStringSchema,
  idempotencyKey: z.string().min(1)
});

export const sendPersonaChatMessageResponseSchema = strictContractObject({
  message: personaChatMessageSchema,
  responseStatus: personaChatResponseStatusSchema,
  outbox: personaChatOutboxSummarySchema
});

export const personaChatToolCallStatusSchema = z.enum(["started", "succeeded", "rejected", "failed"]);

export const personaChatToolCallSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  userMessageId: idStringSchema.optional(),
  toolName: z.string().min(1),
  toolKind: personaChatToolKindSchema,
  inputSummary: z.record(z.string(), z.unknown()),
  outputSummary: z.record(z.string(), z.unknown()),
  status: personaChatToolCallStatusSchema,
  createdAt: isoDateTimeStringSchema
});

export const personaChatTraceSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  userMessageId: idStringSchema,
  targetRoleIds: z.array(idStringSchema),
  usedPersonaCommitIds: z.array(idStringSchema),
  usedProfileBlockIds: z.array(idStringSchema),
  toolCallTraceIds: z.array(idStringSchema),
  replyStatus: personaReplyStatusSchema,
  strategy: z.enum(["fixed", "langchain"]).optional(),
  fallbackReason: z.string().min(1).nullable().optional(),
  rounds: z.number().int().nonnegative().optional(),
  stopReason: z.enum(["completed", "max_rounds", "fallback", "already_completed"]).optional(),
  createdAt: isoDateTimeStringSchema
});

export const startPersonaChatSessionRequestSchema = strictContractObject({
  targetRoleId: idStringSchema,
  defaultCommitId: idStringSchema.optional(),
  title: z.string().min(1).optional(),
  // E6 (ADR-003 A1): session identity, chosen via the role-registry selection component (zero
  // free text). self = the user speaks as themselves (counterpart defaults to the workspace's
  // user_self role); roleplay = the user plays an existing role (counterpartRoleId REQUIRED).
  interlocutorMode: z.enum(["self", "roleplay"]).optional(),
  counterpartRoleId: idStringSchema.optional()
});

export const startPersonaChatSessionResponseSchema = strictContractObject({
  session: personaChatSessionSchema,
  targetRole: profilePreviewTargetRoleSchema,
  activeCommitId: idStringSchema
});

export const agentChatTranscriptSourceSchema = strictContractObject({
  sourceKind: z.literal("agent_chat_transcript"),
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  importPolicy: z.literal("user_messages_only_with_agent_context"),
  allowedUpdateOwnerRoleId: idStringSchema,
  createdAt: isoDateTimeStringSchema
});

export const agentChatTranscriptImportRequestSchema = strictContractObject({
  sessionId: idStringSchema,
  allowedUpdateOwnerRoleId: idStringSchema,
  sourceDocumentId: idStringSchema.optional(),
  retentionPolicy: sourceRetentionPolicySchema.optional(),
  policyVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  modelRef: z.string().min(1).optional()
});

export const agentChatTranscriptImportResultSchema = strictContractObject({
  transcriptSource: agentChatTranscriptSourceSchema,
  sourceDocument: sourceDocumentSchema,
  speakerBindings: z.array(speakerRoleBindingSchema),
  canonicalMessageCount: z.number().int().nonnegative(),
  profileBuild: startProfileBuildResponseSchema,
  importPolicy: z.literal("user_messages_only_with_agent_context"),
  // E5: the session summary generated inside this import (idempotent replays return the stored one).
  sessionSummary: z.string().min(1).optional()
});

export type ProfileBlock = z.infer<typeof profileBlockSchema>;
export type RoleProfileBlockSection = z.infer<typeof roleProfileBlockSectionSchema>;
export type ListWorkspaceRolesToolInput = z.infer<typeof listWorkspaceRolesToolInputSchema>;
export type GetRoleProfileBlockInput = z.infer<typeof getRoleProfileBlockInputSchema>;
export type SearchRelationshipMemoryInput = z.infer<typeof searchRelationshipMemoryInputSchema>;
export type SearchTopicMemoryInput = z.infer<typeof searchTopicMemoryInputSchema>;
export type SearchDecisionMemoryInput = z.infer<typeof searchDecisionMemoryInputSchema>;
export type ListHistorySessionsInput = z.infer<typeof listHistorySessionsInputSchema>;
export type GetHistoryMessagesInput = z.infer<typeof getHistoryMessagesInputSchema>;
export type ProfileReadToolOutput = z.infer<typeof profileReadToolOutputSchema>;
export type ProfileReadRetrievalMeta = z.infer<typeof profileReadRetrievalMetaSchema>;
export type ReplyStatusReasonCode = z.infer<typeof replyStatusReasonCodeSchema>;
export type ReplyStatusDecision = z.infer<typeof replyStatusDecisionSchema>;
export type PersonaReplySignals = z.infer<typeof personaReplySignalsSchema>;
export type AssessPersonaReplyStatusInput = z.infer<typeof assessPersonaReplyStatusInputSchema>;
export type PersonaReplyGenerateInput = z.infer<typeof personaReplyGenerateInputSchema>;
export type PersonaChatFinalOutput = z.infer<typeof personaChatFinalOutputSchema>;
export type PersonaChatSessionStatus = z.infer<typeof personaChatSessionStatusSchema>;
export type PersonaChatSession = z.infer<typeof personaChatSessionSchema>;
export type PersonaChatMessage = z.infer<typeof personaChatMessageSchema>;
export type PersonaChatSender = z.infer<typeof personaChatSenderSchema>;
export type PersonaChatChannel = z.infer<typeof personaChatChannelSchema>;
export type PersonaChatMessageContent = z.infer<typeof personaChatMessageContentSchema>;
export type PersonaChatToolCallRef = z.infer<typeof personaChatToolCallRefSchema>;
export type PersonaChatToolResultSummary = z.infer<typeof personaChatToolResultSummarySchema>;
export type PersonaChatSessionListResponse = z.infer<typeof personaChatSessionListResponseSchema>;
export type PersonaChatSessionDetailResponse = z.infer<typeof personaChatSessionDetailResponseSchema>;
export type PersonaChatMessageListResponse = z.infer<typeof personaChatMessageListResponseSchema>;
export type SendPersonaChatMessageRequest = z.infer<typeof sendPersonaChatMessageRequestSchema>;
export type PersonaChatResponseStatus = z.infer<typeof personaChatResponseStatusSchema>;
export type PersonaChatMessageContextResponse = z.infer<typeof personaChatMessageContextResponseSchema>;
export type PersonaChatOutboxSummary = z.infer<typeof personaChatOutboxSummarySchema>;
export type SendPersonaChatMessageResponse = z.infer<typeof sendPersonaChatMessageResponseSchema>;
export type PersonaChatToolKind = z.infer<typeof personaChatToolKindSchema>;
export type PersonaChatToolCallStatus = z.infer<typeof personaChatToolCallStatusSchema>;
export type PersonaChatToolCall = z.infer<typeof personaChatToolCallSchema>;
export type PersonaChatTrace = z.infer<typeof personaChatTraceSchema>;
export type StartPersonaChatSessionRequest = z.infer<typeof startPersonaChatSessionRequestSchema>;
export type StartPersonaChatSessionResponse = z.infer<typeof startPersonaChatSessionResponseSchema>;
export type AgentChatTranscriptSource = z.infer<typeof agentChatTranscriptSourceSchema>;
export type AgentChatTranscriptImportRequest = z.infer<typeof agentChatTranscriptImportRequestSchema>;
export type AgentChatTranscriptImportResult = z.infer<typeof agentChatTranscriptImportResultSchema>;
