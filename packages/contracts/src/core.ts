// Shared primitive schemas, identifier aliases, and enums for PersonaMemory v10 contracts.
import { z } from "zod";

export const isoDateTimeStringSchema = z.string().datetime({ offset: true });
export const nonEmptyStringSchema = z.string().min(1);
export const idStringSchema = nonEmptyStringSchema;

export type ISODateTimeString = string;
export type WorkspaceId = string;
export type SourceDocumentId = string;
export type SourceSpeakerId = string;
export type WorkspaceRoleId = string;
export type PersonaCommitId = string;
export type PersonaDocumentId = string;
export type ProfileBuildRunId = string;
export type PersonaChatSessionId = string;
export type PersonaChatMessageId = string;
export type ToolCallTraceId = string;

export const conversationSourceKindSchema = z.enum(["uploaded_conversation", "agent_chat_transcript"]);
export const sourceRetentionPolicySchema = z.enum([
  "discard_after_successful_merge",
  "retain_until_user_deletes",
  "retain_for_debug_window"
]);
export const roleProfileClassSchema = z.enum(["target", "context", "other"]);
export const profileSectionSchema = z.enum([
  "role_profile",
  "dialogue_style",
  "decision_action",
  "relationship_memory",
  "topic_memory"
]);
// memory_import opens a commit chain from a Transfer package (ADR-020); conversation_profile_merge
// stays the only trigger the build pipeline writes.
export const personaVersionTriggerSchema = z.enum(["conversation_profile_merge", "memory_import"]);
export const personaReplyStatusSchema = z.enum([
  "answered",
  "needs_clarification",
  "insufficient_profile"
]);

export type ConversationSourceKind = z.infer<typeof conversationSourceKindSchema>;
export type SourceRetentionPolicy = z.infer<typeof sourceRetentionPolicySchema>;
export type RoleProfileClass = z.infer<typeof roleProfileClassSchema>;
export type ProfileSection = z.infer<typeof profileSectionSchema>;
export type PersonaVersionTrigger = z.infer<typeof personaVersionTriggerSchema>;
export type PersonaReplyStatus = z.infer<typeof personaReplyStatusSchema>;

// Creates strict object schemas so model/provider outputs cannot smuggle backend-owned fields.
export function strictContractObject<Shape extends z.ZodRawShape>(shape: Shape): z.ZodObject<Shape> {
  return z.object(shape).strict();
}

