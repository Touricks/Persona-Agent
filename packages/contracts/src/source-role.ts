// Source, speaker, role, and binding DTO schemas for PersonaMemory v10.
import { z } from "zod";
import {
  conversationSourceKindSchema,
  idStringSchema,
  isoDateTimeStringSchema,
  nonEmptyStringSchema,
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
export const maxWorkspaceRoleNoteLength = 500;
export const registryRoleProfileClassSchema = z.enum(["target", "context"]);
export const speakerBindingDecisionSchema = z.enum([
  "bind_existing_target",
  "create_new_target",
  "bind_existing_context",
  "create_new_context",
  "other"
]);

export const workspaceCountsSchema = strictContractObject({
  sourceDocumentCount: z.number().int().nonnegative(),
  workspaceRoleCount: z.number().int().nonnegative(),
  targetRoleCount: z.number().int().nonnegative(),
  profileBuildRunCount: z.number().int().nonnegative(),
  chatSessionCount: z.number().int().nonnegative()
});

export const workspaceActiveProfileSummarySchema = strictContractObject({
  commitNumber: z.number().int().positive(),
  targetRoleDisplayName: nonEmptyStringSchema,
  activeHeadCount: z.number().int().positive()
});

export const workspaceSchema = strictContractObject({
  id: idStringSchema,
  displayName: nonEmptyStringSchema,
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema,
  lastActivityAt: isoDateTimeStringSchema
});

export const workspaceSummarySchema = workspaceSchema.extend({
  activeProfile: workspaceActiveProfileSummarySchema.optional(),
  counts: workspaceCountsSchema.optional()
});

export const workspaceRecordSchema = strictContractObject({
  id: idStringSchema,
  displayName: nonEmptyStringSchema,
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema,
  lastActivityAt: isoDateTimeStringSchema.optional()
});

export const workspaceDisplayNameMaxLength = 15;

const workspaceDisplayNameRequestSchema = z
  .string()
  .refine((value) => value.trim().length >= 1 && value.trim().length <= workspaceDisplayNameMaxLength, {
    message: `Workspace display name must be 1-${workspaceDisplayNameMaxLength} characters.`
  });

export const createWorkspaceRequestSchema = strictContractObject({
  displayName: workspaceDisplayNameRequestSchema
});

export const createWorkspaceResponseSchema = strictContractObject({
  workspace: workspaceRecordSchema
});

export const workspaceResponseSchema = strictContractObject({
  workspace: workspaceSchema,
  activeProfile: workspaceActiveProfileSummarySchema.optional()
});

export const workspaceHomeModuleKeySchema = z.enum([
  "import",
  "roles",
  "profileBuild",
  "profilePreview",
  "chat",
  "trace",
  "transferExport",
  "transferImport"
]);
export const workspaceHomeActivityKeySchema = z.enum([
  "workspace",
  "import",
  "roles",
  "profileBuild",
  "profilePreview",
  "chat",
  "trace",
  "transferExport",
  "transferImport"
]);
export const workspaceHomeModuleStatusSchema = z.enum(["ready", "waiting", "blocked", "unknown"]);

export const workspaceHomeCountsSchema = strictContractObject({
  sourceDocumentCount: z.number().int().nonnegative(),
  pendingSourceDocumentCount: z.number().int().nonnegative(),
  targetRoleCount: z.number().int().nonnegative(),
  contextRoleCount: z.number().int().nonnegative(),
  profileBuildRunCount: z.number().int().nonnegative(),
  activePersonaHeadCount: z.number().int().nonnegative(),
  chatSessionCount: z.number().int().nonnegative(),
  providerTraceCount: z.number().int().nonnegative(),
  chatTraceCount: z.number().int().nonnegative(),
  traceIssueCount: z.number().int().nonnegative()
});

export const workspaceHomeModuleSchema = strictContractObject({
  key: workspaceHomeModuleKeySchema,
  status: workspaceHomeModuleStatusSchema,
  primaryCount: z.number().int().nonnegative(),
  attentionCount: z.number().int().nonnegative(),
  updatedAt: isoDateTimeStringSchema.optional()
});

// Machine code identifying the selected next action; the frontend owns the localized label/reason.
export const workspaceHomeNextActionCodeSchema = z.enum([
  "import_source",
  "bind_source_speakers",
  "build_profile_version",
  "start_chat_session",
  "review_trace"
]);

export const workspaceHomeNextActionSchema = strictContractObject({
  key: workspaceHomeModuleKeySchema,
  code: workspaceHomeNextActionCodeSchema
});

// Activity feed item carries only machine codes and data; the frontend owns the localized label.
// detailText (workspace displayName, user data) is rendered verbatim; count drives manual
// singular/plural detail keys; detailStatus (latest profile build status) maps to a status key.
export const workspaceHomeActivitySchema = strictContractObject({
  key: workspaceHomeActivityKeySchema,
  occurredAt: isoDateTimeStringSchema,
  count: z.number().int().nonnegative().optional(),
  detailText: nonEmptyStringSchema.optional(),
  detailStatus: nonEmptyStringSchema.optional()
});

export const workspaceHomeSummarySchema = strictContractObject({
  workspace: workspaceSchema,
  counts: workspaceHomeCountsSchema,
  modules: z.array(workspaceHomeModuleSchema).min(1),
  nextActions: z.array(workspaceHomeNextActionSchema),
  activity: z.array(workspaceHomeActivitySchema)
});

export const workspaceHomeSummaryResponseSchema = strictContractObject({
  summary: workspaceHomeSummarySchema
});

export const updateWorkspaceRequestSchema = strictContractObject({
  displayName: workspaceDisplayNameRequestSchema.optional()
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
  bindingStatus: z.enum(["pending", "processed"]),
  canDelete: z.boolean(),
  speakerCount: z.number().int().nonnegative(),
  confirmedBindingCount: z.number().int().nonnegative(),
  canonicalMessageCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeStringSchema
});

export const sourceBindingSummaryListResponseSchema = strictContractObject({
  sources: z.array(sourceBindingSummarySchema)
});

// E5: identityKind separates the user's own persona model from imported character personas
// (one user_self per workspace, enforced by a partial unique index).
export const workspaceRoleIdentityKindSchema = z.enum(["user_self", "imported"]);

// Transfer provenance (ADR-020 Q4): sticky earliest-known export identity; absent for locally
// created roles.
export const workspaceRoleOriginSchema = strictContractObject({
  workspaceId: idStringSchema,
  roleId: idStringSchema
});

export const workspaceRoleSummarySchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  displayName: z.string().min(1),
  note: z.string().max(maxWorkspaceRoleNoteLength),
  profileClass: registryRoleProfileClassSchema,
  identityKind: workspaceRoleIdentityKindSchema.optional(),
  origin: workspaceRoleOriginSchema.optional(),
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

export const workspaceRoleSchema = workspaceRoleSummarySchema.extend({
  aliases: z.array(z.string().min(1)).optional()
});

export const createWorkspaceRoleRequestSchema = strictContractObject({
  displayName: nonEmptyStringSchema,
  note: z.string().max(maxWorkspaceRoleNoteLength).optional(),
  profileClass: registryRoleProfileClassSchema,
  identityKind: workspaceRoleIdentityKindSchema.optional()
});

export const updateWorkspaceRoleRequestSchema = strictContractObject({
  displayName: nonEmptyStringSchema.optional(),
  note: z.string().max(maxWorkspaceRoleNoteLength).optional()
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
  action: speakerBindingDecisionSchema,
  status: z.enum(["suggested", "confirmed", "rejected"]),
  confirmedByUser: z.boolean(),
  updatedAt: isoDateTimeStringSchema
});

export const bindExistingTargetDecisionRequestSchema = strictContractObject({
  sourceSpeakerId: idStringSchema,
  decision: z.literal("bind_existing_target"),
  roleId: idStringSchema
});

export const createNewTargetDecisionRequestSchema = strictContractObject({
  sourceSpeakerId: idStringSchema,
  decision: z.literal("create_new_target"),
  displayName: nonEmptyStringSchema,
  note: z.string().max(maxWorkspaceRoleNoteLength).optional()
});

export const bindExistingContextDecisionRequestSchema = strictContractObject({
  sourceSpeakerId: idStringSchema,
  decision: z.literal("bind_existing_context"),
  roleId: idStringSchema
});

export const createNewContextDecisionRequestSchema = strictContractObject({
  sourceSpeakerId: idStringSchema,
  decision: z.literal("create_new_context"),
  displayName: nonEmptyStringSchema,
  note: z.string().max(maxWorkspaceRoleNoteLength).optional()
});

export const otherSpeakerDecisionRequestSchema = strictContractObject({
  sourceSpeakerId: idStringSchema,
  decision: z.literal("other")
});

export const speakerBindingDecisionRequestSchema = z.discriminatedUnion("decision", [
  bindExistingTargetDecisionRequestSchema,
  createNewTargetDecisionRequestSchema,
  bindExistingContextDecisionRequestSchema,
  createNewContextDecisionRequestSchema,
  otherSpeakerDecisionRequestSchema
]);

export const confirmSpeakerBindingRequestSchema = strictContractObject({});

export const confirmSpeakerBindingResponseSchema = strictContractObject({
  bindings: z.array(speakerRoleBindingSchema).min(1),
  workspaceRoles: z.array(workspaceRoleSchema)
});

export const speakerBindingDraftDecisionSchema = z.enum([
  "bind_existing_target",
  "create_new_target",
  "bind_existing_context",
  "create_new_context",
  "bind_draft_person",
  "other"
]);

export const speakerBindingDraftSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sourceDocumentId: idStringSchema,
  sourceSpeakerId: idStringSchema,
  decision: speakerBindingDraftDecisionSchema,
  roleId: idStringSchema.optional(),
  displayName: nonEmptyStringSchema.optional(),
  note: z.string().max(maxWorkspaceRoleNoteLength),
  originSourceSpeakerId: idStringSchema.optional(),
  updatedAt: isoDateTimeStringSchema
});

export const saveSpeakerBindingDraftRequestSchema = z.discriminatedUnion("decision", [
  strictContractObject({ decision: z.literal("bind_existing_target"), roleId: idStringSchema }),
  strictContractObject({
    decision: z.literal("create_new_target"),
    displayName: nonEmptyStringSchema,
    note: z.string().max(maxWorkspaceRoleNoteLength).optional()
  }),
  strictContractObject({ decision: z.literal("bind_existing_context"), roleId: idStringSchema }),
  strictContractObject({
    decision: z.literal("create_new_context"),
    displayName: nonEmptyStringSchema,
    note: z.string().max(maxWorkspaceRoleNoteLength).optional()
  }),
  strictContractObject({ decision: z.literal("bind_draft_person"), originSourceSpeakerId: idStringSchema }),
  strictContractObject({ decision: z.literal("other") })
]);

export const saveSpeakerBindingDraftResponseSchema = strictContractObject({
  bindingDraft: speakerBindingDraftSchema
});

export const sourceSpeakerListResponseSchema = strictContractObject({
  sourceSpeakers: z.array(sourceSpeakerSchema),
  bindings: z.array(speakerRoleBindingSchema),
  bindingDrafts: z.array(speakerBindingDraftSchema)
});

export type SourceFormat = z.infer<typeof sourceFormatSchema>;
export type ImportQualityPayload = z.infer<typeof importQualityPayloadSchema>;
export type WorkspaceCounts = z.infer<typeof workspaceCountsSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;
export type WorkspaceActiveProfileSummary = z.infer<typeof workspaceActiveProfileSummarySchema>;
export type CreateWorkspaceRequest = z.infer<typeof createWorkspaceRequestSchema>;
export type WorkspaceRecord = z.infer<typeof workspaceRecordSchema>;
export type CreateWorkspaceResponse = z.infer<typeof createWorkspaceResponseSchema>;
export type WorkspaceResponse = z.infer<typeof workspaceResponseSchema>;
export type WorkspaceHomeModuleKey = z.infer<typeof workspaceHomeModuleKeySchema>;
export type WorkspaceHomeActivityKey = z.infer<typeof workspaceHomeActivityKeySchema>;
export type WorkspaceHomeModuleStatus = z.infer<typeof workspaceHomeModuleStatusSchema>;
export type WorkspaceHomeCounts = z.infer<typeof workspaceHomeCountsSchema>;
export type WorkspaceHomeModule = z.infer<typeof workspaceHomeModuleSchema>;
export type WorkspaceHomeNextActionCode = z.infer<typeof workspaceHomeNextActionCodeSchema>;
export type WorkspaceHomeNextAction = z.infer<typeof workspaceHomeNextActionSchema>;
export type WorkspaceHomeActivity = z.infer<typeof workspaceHomeActivitySchema>;
export type WorkspaceHomeSummary = z.infer<typeof workspaceHomeSummarySchema>;
export type WorkspaceHomeSummaryResponse = z.infer<typeof workspaceHomeSummaryResponseSchema>;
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
export type WorkspaceRoleSummary = z.infer<typeof workspaceRoleSummarySchema>;
export type WorkspaceRoleIdentityKind = z.infer<typeof workspaceRoleIdentityKindSchema>;
export type WorkspaceRoleOrigin = z.infer<typeof workspaceRoleOriginSchema>;
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;
export type CreateWorkspaceRoleRequest = z.infer<typeof createWorkspaceRoleRequestSchema>;
export type UpdateWorkspaceRoleRequest = z.infer<typeof updateWorkspaceRoleRequestSchema>;
export type WorkspaceRoleResponse = z.infer<typeof workspaceRoleResponseSchema>;
export type WorkspaceRoleListResponse = z.infer<typeof workspaceRoleListResponseSchema>;
export type SpeakerRoleBinding = z.infer<typeof speakerRoleBindingSchema>;
export type SpeakerBindingDecision = z.infer<typeof speakerBindingDecisionSchema>;
export type SpeakerBindingDecisionRequest = z.infer<typeof speakerBindingDecisionRequestSchema>;
export type ConfirmSpeakerBindingRequest = z.infer<typeof confirmSpeakerBindingRequestSchema>;
export type ConfirmSpeakerBindingResponse = z.infer<typeof confirmSpeakerBindingResponseSchema>;
export type SourceSpeakerListResponse = z.infer<typeof sourceSpeakerListResponseSchema>;
export type SpeakerBindingDraftDecision = z.infer<typeof speakerBindingDraftDecisionSchema>;
export type SpeakerBindingDraft = z.infer<typeof speakerBindingDraftSchema>;
export type SaveSpeakerBindingDraftRequest = z.infer<typeof saveSpeakerBindingDraftRequestSchema>;
export type SaveSpeakerBindingDraftResponse = z.infer<typeof saveSpeakerBindingDraftResponseSchema>;
