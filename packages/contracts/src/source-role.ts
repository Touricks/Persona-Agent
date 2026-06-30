// Source, speaker, role, and binding DTO schemas for PersonaMemory v10.
import { z } from "zod";
import {
  conversationSourceKindSchema,
  idStringSchema,
  isoDateTimeStringSchema,
  roleProfileClassSchema,
  sourceRetentionPolicySchema,
  strictContractObject
} from "./core";

export const sourceDocumentSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sourceKind: conversationSourceKindSchema,
  filename: z.string().min(1).optional(),
  rawTextHash: z.string().min(1),
  retentionPolicy: sourceRetentionPolicySchema,
  parseStatus: z.enum(["pending", "parsed", "warning", "failed"]),
  lifecycleStatus: z.enum(["staged", "building", "merged", "discarded", "failed"]),
  createdAt: isoDateTimeStringSchema
});

export const sourceSpeakerSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sourceDocumentId: idStringSchema,
  sourceSpeakerLabel: z.string().min(1),
  sampleText: z.string().min(1).optional(),
  messageCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeStringSchema
});

export const workspaceRoleSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  displayName: z.string().min(1),
  aliases: z.array(z.string().min(1)),
  profileClass: roleProfileClassSchema,
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

export const speakerRoleBindingSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sourceDocumentId: idStringSchema,
  sourceSpeakerId: idStringSchema,
  workspaceRoleId: idStringSchema.optional(),
  action: z.enum(["bind_existing", "create_new", "unknown", "ignore"]),
  status: z.enum(["suggested", "confirmed", "rejected"]),
  confirmedByUser: z.boolean(),
  updatedAt: isoDateTimeStringSchema
});

export type SourceDocument = z.infer<typeof sourceDocumentSchema>;
export type SourceSpeaker = z.infer<typeof sourceSpeakerSchema>;
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;
export type SpeakerRoleBinding = z.infer<typeof speakerRoleBindingSchema>;

