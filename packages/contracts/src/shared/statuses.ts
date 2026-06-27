import { z } from "zod";

export const sourceImportFormats = ["feishu_txt", "jsonl", "system_correction_jsonl"] as const;
export const sourceParseStatuses = ["pending", "parsed", "warning", "failed"] as const;
export const sourceMergeStatuses = ["staged", "merged", "failed", "discarded"] as const;
export const personTypes = ["self", "known_person", "unknown_person", "system_or_bot"] as const;
export const speakerBindingActions = ["bind_existing", "create_new", "unknown", "ignore"] as const;
export const bindingStatuses = ["suggested", "confirmed", "rejected"] as const;
export const lensRoles = ["perspective", "target", "context", "excluded"] as const;
export const messageTypes = ["human_message", "system_message", "attachment_marker", "unknown"] as const;
export const parserQualities = ["exact", "normalized", "warning"] as const;
export const evidenceWindowBuildReasons = [
  "reply_graph",
  "time_gap",
  "speaker_change",
  "max_messages",
  "max_tokens",
  "overlap"
] as const;
export const observationDomains = ["core", "dialogue", "decision", "relationship", "topic"] as const;
export const observationRoles = ["supporting", "counter", "context"] as const;
export const patternLifecycleValues = ["candidate", "active", "mixed", "needs_more_evidence", "disabled"] as const;
export const commitTriggers = ["source_merge", "user_correction", "pattern_disable", "restore", "no_change"] as const;
export const answerModes = ["direct", "applied", "bounded", "no_answer"] as const;
export const jobQueueNames = [
  "import-normalization",
  "outbox-publish",
  "evidence-window-build",
  "window-extraction-orchestration",
  "observation-validation",
  "person-evidence-indexing",
  "cross-window-aggregation",
  "persona-snapshot-build",
  "persona-document-build",
  "persona-answer",
  "evaluation"
] as const;
export const queueOutboxStatuses = ["pending", "publishing", "sent", "failed_retryable", "failed_final"] as const;

export const sourceImportFormatSchema = z.enum(sourceImportFormats);
export const sourceParseStatusSchema = z.enum(sourceParseStatuses);
export const sourceMergeStatusSchema = z.enum(sourceMergeStatuses);
export const personTypeSchema = z.enum(personTypes);
export const speakerBindingActionSchema = z.enum(speakerBindingActions);
export const bindingStatusSchema = z.enum(bindingStatuses);
export const lensRoleSchema = z.enum(lensRoles);
export const messageTypeSchema = z.enum(messageTypes);
export const parserQualitySchema = z.enum(parserQualities);
export const evidenceWindowBuildReasonSchema = z.enum(evidenceWindowBuildReasons);
export const observationDomainSchema = z.enum(observationDomains);
export const observationRoleSchema = z.enum(observationRoles);
export const patternLifecycleSchema = z.enum(patternLifecycleValues);
export const commitTriggerSchema = z.enum(commitTriggers);
export const answerModeSchema = z.enum(answerModes);
export const jobQueueNameSchema = z.enum(jobQueueNames);
export const queueOutboxStatusSchema = z.enum(queueOutboxStatuses);

export type SourceImportFormat = z.infer<typeof sourceImportFormatSchema>;
export type SourceParseStatus = z.infer<typeof sourceParseStatusSchema>;
export type SourceMergeStatus = z.infer<typeof sourceMergeStatusSchema>;
export type PersonType = z.infer<typeof personTypeSchema>;
export type SpeakerBindingAction = z.infer<typeof speakerBindingActionSchema>;
export type BindingStatus = z.infer<typeof bindingStatusSchema>;
export type LensRole = z.infer<typeof lensRoleSchema>;
export type ObservationDomain = z.infer<typeof observationDomainSchema>;
export type ObservationRole = z.infer<typeof observationRoleSchema>;
export type PatternLifecycle = z.infer<typeof patternLifecycleSchema>;
export type CommitTrigger = z.infer<typeof commitTriggerSchema>;
export type AnswerMode = z.infer<typeof answerModeSchema>;
export type JobQueueName = z.infer<typeof jobQueueNameSchema>;
export type QueueOutboxStatus = z.infer<typeof queueOutboxStatusSchema>;
