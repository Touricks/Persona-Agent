import { z } from "zod";

export const workflowStatuses = [
  "workspace_draft",
  "source_uploaded",
  "timeline_normalizing",
  "timeline_ready",
  "binding_required",
  "binding_complete",
  "cards_extracting",
  "cards_review_required",
  "answer_ready",
  "answer_generating",
  "answer_complete",
  "correction_available",
  "memory_updating",
  "memory_ready",
  "evidence_gap_recorded",
  "upload_failed",
  "timeline_failed",
  "cards_failed",
  "answer_failed",
  "memory_failed"
] as const;

export const productRoles = ["ideal_role", "user", "others"] as const;
export const answerModes = ["direct", "applied", "bounded", "no_answer"] as const;
export const cardReviewStatuses = ["proposed", "accepted", "edited", "disabled", "deferred"] as const;
export const sourceKinds = ["wechat_txt", "feishu_txt", "meeting_txt", "unknown_txt"] as const;
export const supportKinds = ["direct_expression", "inferred_pattern", "context"] as const;
export const feedbackTypes = [
  "incorrect_or_incomplete",
  "not_what_asked_for",
  "slow_or_buggy",
  "style_or_tone",
  "safety_or_legal",
  "other"
] as const;
export const correctionKinds = [
  "wrong_evidence",
  "wrong_role",
  "wrong_pattern",
  "too_certain",
  "tone_or_boundary",
  "other"
] as const;
export const correctionStatuses = ["active", "revoked"] as const;
export const memoryDocumentStatuses = ["active", "rebuilding", "failed"] as const;
export const memoryEntryKinds = [
  "judgment_pattern",
  "communication_preference",
  "correction",
  "boundary",
  "evidence_gap",
  "reference"
] as const;
export const memoryEntryStatuses = ["active", "revoked", "superseded"] as const;
export const memoryPatchValidationStatuses = ["valid", "invalid"] as const;
export const evidenceGapStatuses = ["open", "merged", "resolved"] as const;
export const personalityExtractionRunStatuses = ["pending", "completed", "failed"] as const;

export const workflowStatusSchema = z.enum(workflowStatuses);
export const productRoleSchema = z.enum(productRoles);
export const answerModeSchema = z.enum(answerModes);
export const cardReviewStatusSchema = z.enum(cardReviewStatuses);
export const sourceKindSchema = z.enum(sourceKinds);
export const supportKindSchema = z.enum(supportKinds);
export const feedbackTypeSchema = z.enum(feedbackTypes);
export const correctionKindSchema = z.enum(correctionKinds);
export const correctionStatusSchema = z.enum(correctionStatuses);
export const memoryDocumentStatusSchema = z.enum(memoryDocumentStatuses);
export const memoryEntryKindSchema = z.enum(memoryEntryKinds);
export const memoryEntryStatusSchema = z.enum(memoryEntryStatuses);
export const memoryPatchValidationStatusSchema = z.enum(memoryPatchValidationStatuses);
export const evidenceGapStatusSchema = z.enum(evidenceGapStatuses);
export const personalityExtractionRunStatusSchema = z.enum(personalityExtractionRunStatuses);

export type WorkflowStatus = z.infer<typeof workflowStatusSchema>;
export type ProductRole = z.infer<typeof productRoleSchema>;
export type AnswerMode = z.infer<typeof answerModeSchema>;
export type CardReviewStatus = z.infer<typeof cardReviewStatusSchema>;
export type SourceKind = z.infer<typeof sourceKindSchema>;
export type FeedbackType = z.infer<typeof feedbackTypeSchema>;
export type MemoryEntryStatus = z.infer<typeof memoryEntryStatusSchema>;
export type PersonalityExtractionRunStatus = z.infer<typeof personalityExtractionRunStatusSchema>;
