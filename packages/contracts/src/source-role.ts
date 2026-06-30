// Source, speaker, role, and binding DTO schemas for PersonaMemory v10.
import { z } from "zod";
import {
  conversationSourceKindSchema,
  idStringSchema,
  isoDateTimeStringSchema,
  nonEmptyStringSchema,
  roleProfileClassSchema,
  sourceRetentionPolicySchema,
  strictContractObject
} from "./core";

export const sourceFormatSchema = z.enum(["feishu_text", "canonical_jsonl"]);
export const parserQualitySchema = z.enum(["exact", "normalized", "warning"]);
export const canonicalMessageTypeSchema = z.enum(["human_message", "system_message", "attachment_marker", "unknown"]);
export const importQualityStatusSchema = z.enum(["parsed", "warning", "failed"]);
export const importQualityPayloadSchema = strictContractObject({
  format: sourceFormatSchema,
  status: importQualityStatusSchema,
  messageCount: z.number().int().nonnegative(),
  speakerCount: z.number().int().nonnegative(),
  warnings: z.array(nonEmptyStringSchema),
  failureReason: nonEmptyStringSchema.optional()
});

export const workspaceIdSchema = idStringSchema;
export const maxBulkDeleteWorkspaceCount = 50;

export const workspaceCountsSchema = strictContractObject({
  sourceDocumentCount: z.number().int().nonnegative(),
  workspaceRoleCount: z.number().int().nonnegative(),
  profileBuildRunCount: z.number().int().nonnegative(),
  chatSessionCount: z.number().int().nonnegative()
});

export const workspaceSchema = strictContractObject({
  id: idStringSchema,
  displayName: nonEmptyStringSchema,
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema,
  lastActivityAt: isoDateTimeStringSchema
});

export const workspaceSummarySchema = workspaceSchema.extend({
  counts: workspaceCountsSchema.optional()
});

export const workspaceRecordSchema = strictContractObject({
  id: idStringSchema,
  displayName: nonEmptyStringSchema,
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema,
  lastActivityAt: isoDateTimeStringSchema.optional()
});

export const createWorkspaceRequestSchema = strictContractObject({
  displayName: z.string()
});

export const createWorkspaceResponseSchema = strictContractObject({
  workspace: workspaceRecordSchema
});

export const workspaceResponseSchema = strictContractObject({
  workspace: workspaceSchema
});

export const updateWorkspaceRequestSchema = strictContractObject({
  displayName: z.string().optional()
});

export const listWorkspacesResponseSchema = strictContractObject({
  workspaces: z.array(workspaceSummarySchema)
});

export const deleteWorkspaceResponseSchema = strictContractObject({
  workspaceId: workspaceIdSchema,
  deletedAt: isoDateTimeStringSchema
});

export const bulkDeleteWorkspacesRequestSchema = strictContractObject({
  workspaceIds: z
    .array(workspaceIdSchema)
    .min(1)
    .max(maxBulkDeleteWorkspaceCount)
    .superRefine((workspaceIds, context) => {
      const seenWorkspaceIds = new Set<string>();
      for (const [index, workspaceId] of workspaceIds.entries()) {
        if (seenWorkspaceIds.has(workspaceId)) {
          context.addIssue({
            code: "custom",
            message: "workspaceIds must be unique.",
            path: [index]
          });
        }
        seenWorkspaceIds.add(workspaceId);
      }
    })
});

export const bulkDeleteWorkspacesResponseSchema = strictContractObject({
  deletedWorkspaceIds: z.array(workspaceIdSchema).min(1).max(maxBulkDeleteWorkspaceCount),
  deletedAt: isoDateTimeStringSchema
});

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

export const conversationSourceImportRequestSchema = strictContractObject({
  sourceKind: conversationSourceKindSchema,
  sourceFormat: sourceFormatSchema,
  filename: nonEmptyStringSchema.optional(),
  rawText: nonEmptyStringSchema,
  retentionPolicy: sourceRetentionPolicySchema.optional()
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

export const canonicalConversationMessageSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sourceDocumentId: idStringSchema,
  sourceMessageId: nonEmptyStringSchema,
  orderIndex: z.number().int().nonnegative(),
  timestamp: isoDateTimeStringSchema.optional(),
  sourceSpeakerLabel: nonEmptyStringSchema,
  text: nonEmptyStringSchema,
  replyTo: z.array(nonEmptyStringSchema),
  sourceSpan: z.record(z.string(), z.unknown()),
  parserQuality: parserQualitySchema.optional(),
  messageType: canonicalMessageTypeSchema,
  createdAt: isoDateTimeStringSchema
});

export const importQualityReportSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sourceDocumentId: idStringSchema,
  report: importQualityPayloadSchema,
  createdAt: isoDateTimeStringSchema
});

export const conversationSourceImportResponseSchema = strictContractObject({
  sourceDocument: sourceDocumentSchema,
  speakerCount: z.number().int().nonnegative(),
  canonicalMessageCount: z.number().int().nonnegative(),
  storageUri: nonEmptyStringSchema,
  importQuality: importQualityReportSchema
});

export const sourceBindingSummarySchema = strictContractObject({
  sourceDocumentId: idStringSchema,
  filename: z.string().min(1).optional(),
  parseStatus: z.enum(["pending", "parsed", "warning", "failed"]),
  lifecycleStatus: z.enum(["staged", "building", "merged", "discarded", "failed"]),
  speakerCount: z.number().int().nonnegative(),
  confirmedBindingCount: z.number().int().nonnegative(),
  canonicalMessageCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeStringSchema
});

export const sourceBindingSummaryListResponseSchema = strictContractObject({
  sources: z.array(sourceBindingSummarySchema)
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

export const createWorkspaceRoleRequestSchema = strictContractObject({
  displayName: nonEmptyStringSchema,
  aliases: z.array(nonEmptyStringSchema).optional(),
  profileClass: roleProfileClassSchema
});

export const updateWorkspaceRoleRequestSchema = strictContractObject({
  displayName: nonEmptyStringSchema.optional(),
  aliases: z.array(nonEmptyStringSchema).optional(),
  profileClass: roleProfileClassSchema.optional()
});

export const workspaceRoleResponseSchema = strictContractObject({
  role: workspaceRoleSchema
});

export const workspaceRoleListResponseSchema = strictContractObject({
  roles: z.array(workspaceRoleSchema)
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

export const confirmSpeakerBindingRequestSchema = strictContractObject({
  sourceSpeakerId: idStringSchema,
  action: z.enum(["bind_existing", "create_new", "unknown", "ignore"]),
  workspaceRoleId: idStringSchema.optional(),
  newRole: createWorkspaceRoleRequestSchema.optional()
});

export const confirmSpeakerBindingResponseSchema = strictContractObject({
  binding: speakerRoleBindingSchema,
  workspaceRole: workspaceRoleSchema.optional()
});

export const sourceSpeakerListResponseSchema = strictContractObject({
  sourceSpeakers: z.array(sourceSpeakerSchema),
  bindings: z.array(speakerRoleBindingSchema)
});

export type SourceFormat = z.infer<typeof sourceFormatSchema>;
export type ImportQualityPayload = z.infer<typeof importQualityPayloadSchema>;
export type WorkspaceCounts = z.infer<typeof workspaceCountsSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;
export type CreateWorkspaceRequest = z.infer<typeof createWorkspaceRequestSchema>;
export type WorkspaceRecord = z.infer<typeof workspaceRecordSchema>;
export type CreateWorkspaceResponse = z.infer<typeof createWorkspaceResponseSchema>;
export type WorkspaceResponse = z.infer<typeof workspaceResponseSchema>;
export type UpdateWorkspaceRequest = z.infer<typeof updateWorkspaceRequestSchema>;
export type ListWorkspacesResponse = z.infer<typeof listWorkspacesResponseSchema>;
export type DeleteWorkspaceResponse = z.infer<typeof deleteWorkspaceResponseSchema>;
export type BulkDeleteWorkspacesRequest = z.infer<typeof bulkDeleteWorkspacesRequestSchema>;
export type BulkDeleteWorkspacesResponse = z.infer<typeof bulkDeleteWorkspacesResponseSchema>;
export type SourceDocument = z.infer<typeof sourceDocumentSchema>;
export type ConversationSourceImportRequest = z.infer<typeof conversationSourceImportRequestSchema>;
export type SourceSpeaker = z.infer<typeof sourceSpeakerSchema>;
export type CanonicalConversationMessage = z.infer<typeof canonicalConversationMessageSchema>;
export type ImportQualityReport = z.infer<typeof importQualityReportSchema>;
export type ConversationSourceImportResponse = z.infer<typeof conversationSourceImportResponseSchema>;
export type SourceBindingSummary = z.infer<typeof sourceBindingSummarySchema>;
export type SourceBindingSummaryListResponse = z.infer<typeof sourceBindingSummaryListResponseSchema>;
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;
export type CreateWorkspaceRoleRequest = z.infer<typeof createWorkspaceRoleRequestSchema>;
export type UpdateWorkspaceRoleRequest = z.infer<typeof updateWorkspaceRoleRequestSchema>;
export type WorkspaceRoleResponse = z.infer<typeof workspaceRoleResponseSchema>;
export type WorkspaceRoleListResponse = z.infer<typeof workspaceRoleListResponseSchema>;
export type SpeakerRoleBinding = z.infer<typeof speakerRoleBindingSchema>;
export type ConfirmSpeakerBindingRequest = z.infer<typeof confirmSpeakerBindingRequestSchema>;
export type ConfirmSpeakerBindingResponse = z.infer<typeof confirmSpeakerBindingResponseSchema>;
export type SourceSpeakerListResponse = z.infer<typeof sourceSpeakerListResponseSchema>;
