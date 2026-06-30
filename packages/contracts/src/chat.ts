// Persona Chat, reply-status, and chat transcript DTO schemas for PersonaMemory v10.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  personaReplyStatusSchema,
  profileSectionSchema,
  strictContractObject
} from "./core";

export const profileBlockSchema = strictContractObject({
  blockId: idStringSchema,
  workspaceId: idStringSchema,
  roleId: idStringSchema,
  personaCommitId: idStringSchema,
  section: profileSectionSchema,
  content: z.string().min(1)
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
  profileBlockIds: z.array(idStringSchema),
  clarificationSlot: z.enum(["target_role", "counterpart_role", "topic"]).optional(),
  shortBoundaryNote: z.string().min(1).optional()
});

export const personaChatFinalOutputSchema = strictContractObject({
  messageText: z.string().min(1),
  optionalActionHint: z.enum(["ask_user_to_clarify", "suggest_more_conversation_import"]).optional()
});

export const personaChatMessageSchema = strictContractObject({
  id: idStringSchema,
  sessionId: idStringSchema,
  sender: z.enum(["user", "persona_agent", "assistant_system"]),
  text: z.string().min(1),
  replyStatus: personaReplyStatusSchema.optional(),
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
  createdAt: isoDateTimeStringSchema
});

export const agentChatTranscriptSourceSchema = strictContractObject({
  sourceKind: z.literal("agent_chat_transcript"),
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  importPolicy: z.literal("user_messages_only_with_agent_context"),
  allowedUpdateOwnerRoleId: idStringSchema,
  createdAt: isoDateTimeStringSchema
});

export type ProfileBlock = z.infer<typeof profileBlockSchema>;
export type ReplyStatusReasonCode = z.infer<typeof replyStatusReasonCodeSchema>;
export type ReplyStatusDecision = z.infer<typeof replyStatusDecisionSchema>;
export type PersonaChatFinalOutput = z.infer<typeof personaChatFinalOutputSchema>;
export type PersonaChatMessage = z.infer<typeof personaChatMessageSchema>;
export type PersonaChatTrace = z.infer<typeof personaChatTraceSchema>;
export type AgentChatTranscriptSource = z.infer<typeof agentChatTranscriptSourceSchema>;

