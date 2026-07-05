// Profile Preview dashboard read-model DTO schemas for active PersonaDocument views.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  profileSectionSchema,
  strictContractObject
} from "./core";
import { profileBuildSectionStatusMapSchema } from "./profile-build";
import { personaDocumentSchema } from "./persona-document";

export const profilePreviewEmptyStateReasonSchema = z.enum([
  "no_target_roles",
  "target_not_found",
  "target_has_no_active_persona_document",
  "commit_not_found"
]);

export const profilePreviewTargetRoleSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  displayName: z.string().min(1),
  note: z.string(),
  hasActivePersonaDocument: z.boolean(),
  activeCommitId: idStringSchema.optional(),
  activeCommitNumber: z.number().int().positive().optional(),
  activeCommitCreatedAt: isoDateTimeStringSchema.optional(),
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

export const profilePreviewCommitMetadataSchema = strictContractObject({
  personaDocumentId: idStringSchema,
  personaCommitId: idStringSchema,
  commitNumber: z.number().int().positive(),
  parentCommitId: idStringSchema.optional(),
  createdAt: isoDateTimeStringSchema,
  sourceManifestHash: z.string().min(1),
  profileDocumentHash: z.string().min(1),
  lastProfileBuildRunId: idStringSchema.optional(),
  changedSections: z.array(z.string().min(1)).optional(),
  sourceDocumentCount: z.number().int().nonnegative().optional()
});

export const profilePreviewVersionTimelineItemSchema = strictContractObject({
  personaCommitId: idStringSchema,
  commitNumber: z.number().int().positive(),
  createdAt: isoDateTimeStringSchema,
  isActive: z.boolean(),
  isSelected: z.boolean(),
  changedSections: z.array(z.string().min(1)).optional(),
  sourceDocumentCount: z.number().int().nonnegative().optional()
});

// Partial map of profile domain to the persisted, worker-redacted no-evidence reason for an
// empty_no_evidence section. Additive Preview field (B6b): only populated for sections whose producing
// run recorded a noEvidenceReason, rendered as tri-state badge tooltip text (Preview shows no raw source).
export const profilePreviewNoEvidenceReasonMapSchema = z.partialRecord(profileSectionSchema, z.string().min(1));

export const profilePreviewResponseSchema = strictContractObject({
  workspaceId: idStringSchema,
  targetRoles: z.array(profilePreviewTargetRoleSchema),
  selectedTargetRoleId: idStringSchema.optional(),
  emptyStateReason: profilePreviewEmptyStateReasonSchema.optional(),
  activeCommit: profilePreviewCommitMetadataSchema.optional(),
  versionTimeline: z.array(profilePreviewVersionTimelineItemSchema).optional(),
  personaDocument: personaDocumentSchema.optional(),
  roleDisplayNames: z.record(idStringSchema, z.string().min(1)),
  // Additive B6b tri-state badge inputs derived from the run that produced the previewed commit
  // (activeCommit.lastProfileBuildRunId). Both optional: absent when the commit cannot be tied to a run
  // or the run predates per-section outcomes, so Preview badges fall back to the neutral "未构建" state.
  sectionStatuses: profileBuildSectionStatusMapSchema.optional(),
  noEvidenceReasons: profilePreviewNoEvidenceReasonMapSchema.optional()
});

export type ProfilePreviewEmptyStateReason = z.infer<typeof profilePreviewEmptyStateReasonSchema>;
export type ProfilePreviewTargetRole = z.infer<typeof profilePreviewTargetRoleSchema>;
export type ProfilePreviewCommitMetadata = z.infer<typeof profilePreviewCommitMetadataSchema>;
export type ProfilePreviewVersionTimelineItem = z.infer<typeof profilePreviewVersionTimelineItemSchema>;
export type ProfilePreviewNoEvidenceReasonMap = z.infer<typeof profilePreviewNoEvidenceReasonMapSchema>;
export type ProfilePreviewResponse = z.infer<typeof profilePreviewResponseSchema>;
