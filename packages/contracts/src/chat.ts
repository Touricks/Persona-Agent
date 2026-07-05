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

export const roleProfileBlockSectionSchema = z.enum(["role_profile", "dialogue_style", "decision_action"]);

export const listWorkspaceRolesToolInputSchema = strictContractObject({
  workspaceId: idStringSchema
});

export const getRoleProfileBlockInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  roleId: idStringSchema,
  personaCommitId: idStringSchema.optional(),
  section: roleProfileBlockSectionSchema
});

export const getRelationshipProfileBlockInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  ownerRoleId: idStringSchema,
  counterpartRoleId: idStringSchema,
  personaCommitId: idStringSchema.optional()
});

export const searchTopicProfileBlockInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  roleId: idStringSchema,
  topicHint: z.string().min(1),
  personaCommitId: idStringSchema.optional()
});

export const getChatHistoryBlockInputSchema = strictContractObject({
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  beforeMessageId: idStringSchema.optional(),
  limit: z.number().int().positive().max(50).optional()
});

export const profileReadToolOutputSchema = strictContractObject({
  profileBlock: z.string().min(1)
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
  userMessage: z.string().min(1)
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
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

export const personaChatMessageSchema = strictContractObject({
  id: idStringSchema,
  sessionId: idStringSchema,
  sender: z.enum(["user", "persona_agent", "assistant_system"]),
  text: z.string().min(1),
  replyStatus: personaReplyStatusSchema.optional(),
  createdAt: isoDateTimeStringSchema
});

export const personaChatSessionListResponseSchema = strictContractObject({
  sessions: z.array(personaChatSessionSchema)
});

export const personaChatSessionDetailResponseSchema = strictContractObject({
  session: personaChatSessionSchema,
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

export const personaChatToolKindSchema = z.enum(["profile_read", "reply_status", "workflow_control", "trace"]);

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
  title: z.string().min(1).optional()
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
  importPolicy: z.literal("user_messages_only_with_agent_context")
});

export type ProfileBlock = z.infer<typeof profileBlockSchema>;
export type RoleProfileBlockSection = z.infer<typeof roleProfileBlockSectionSchema>;
export type ListWorkspaceRolesToolInput = z.infer<typeof listWorkspaceRolesToolInputSchema>;
export type GetRoleProfileBlockInput = z.infer<typeof getRoleProfileBlockInputSchema>;
export type GetRelationshipProfileBlockInput = z.infer<typeof getRelationshipProfileBlockInputSchema>;
export type SearchTopicProfileBlockInput = z.infer<typeof searchTopicProfileBlockInputSchema>;
export type GetChatHistoryBlockInput = z.infer<typeof getChatHistoryBlockInputSchema>;
export type ProfileReadToolOutput = z.infer<typeof profileReadToolOutputSchema>;
export type ReplyStatusReasonCode = z.infer<typeof replyStatusReasonCodeSchema>;
export type ReplyStatusDecision = z.infer<typeof replyStatusDecisionSchema>;
export type PersonaReplySignals = z.infer<typeof personaReplySignalsSchema>;
export type AssessPersonaReplyStatusInput = z.infer<typeof assessPersonaReplyStatusInputSchema>;
export type PersonaReplyGenerateInput = z.infer<typeof personaReplyGenerateInputSchema>;
export type PersonaChatFinalOutput = z.infer<typeof personaChatFinalOutputSchema>;
export type PersonaChatSessionStatus = z.infer<typeof personaChatSessionStatusSchema>;
export type PersonaChatSession = z.infer<typeof personaChatSessionSchema>;
export type PersonaChatMessage = z.infer<typeof personaChatMessageSchema>;
export type PersonaChatSessionListResponse = z.infer<typeof personaChatSessionListResponseSchema>;
export type PersonaChatSessionDetailResponse = z.infer<typeof personaChatSessionDetailResponseSchema>;
export type PersonaChatMessageListResponse = z.infer<typeof personaChatMessageListResponseSchema>;
export type SendPersonaChatMessageRequest = z.infer<typeof sendPersonaChatMessageRequestSchema>;
export type PersonaChatResponseStatus = z.infer<typeof personaChatResponseStatusSchema>;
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
