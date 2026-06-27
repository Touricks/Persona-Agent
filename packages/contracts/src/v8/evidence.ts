import { z } from "zod";

import {
  evidenceRefIdSchema,
  evidenceWindowIdSchema,
  messageIdSchema,
  observationRecordIdSchema,
  personEvidenceIndexIdSchema,
  personIdSchema,
  sourceDocumentIdSchema,
  workspaceIdSchema
} from "../shared/ids.js";
import { isoDateTimeStringSchema, sourceSpanSchema } from "./source.js";

const evidenceWindowBuildReasonV8Schema = z.enum([
  "reply_thread",
  "time_gap",
  "speaker_change",
  "max_messages",
  "max_tokens",
  "overlap"
]);

export const personaDomainSchema = z.enum(["core", "dialogue", "decision", "relationship", "topic"]);

const corePatternKeySchema = z.enum([
  "core_motivation",
  "value_priority",
  "tradeoff_preference",
  "responsibility_boundary",
  "truth_integrity_norm",
  "relationship_norm",
  "growth_learning_norm",
  "risk_safety_norm",
  "resource_time_norm"
]);

const dialoguePatternKeySchema = z.enum([
  "directness",
  "hedging",
  "warmth",
  "supportiveness",
  "boundary",
  "initiative",
  "conflict_style",
  "repair_style",
  "evidence_orientation",
  "emotional_disclosure",
  "memory_usage"
]);

const decisionPatternKeySchema = z.enum([
  "problem_framing",
  "decision_criteria",
  "evidence_threshold",
  "risk_handling",
  "uncertainty_handling",
  "tradeoff_style",
  "responsibility_boundary",
  "time_horizon",
  "stakeholder_consideration",
  "action_orientation"
]);

const relationshipPatternKeySchema = z.enum([
  "attitude",
  "trust",
  "closeness",
  "role_expectation",
  "interaction_pattern",
  "conflict_repair",
  "stage_change"
]);

const topicPatternKeySchema = z.enum([
  "stance",
  "preference",
  "recurring_concern",
  "risk_boundary",
  "relevant_experience"
]);

export const personaPatternKeySchema = z.discriminatedUnion("domain", [
  z.object({ domain: z.literal("core"), key: corePatternKeySchema }).strict(),
  z.object({ domain: z.literal("dialogue"), key: dialoguePatternKeySchema }).strict(),
  z.object({ domain: z.literal("decision"), key: decisionPatternKeySchema }).strict(),
  z.object({ domain: z.literal("relationship"), key: relationshipPatternKeySchema }).strict(),
  z.object({ domain: z.literal("topic"), key: topicPatternKeySchema }).strict()
]);

export const observationValidationStatusSchema = z.enum(["validated", "rejected"]);

export const evidenceRoleSchema = z.enum([
  "support",
  "counter",
  "speaker",
  "participant",
  "mentioned",
  "third_party_report"
]);

export const evidenceBindingStatusSchema = z.enum(["confirmed", "unknown", "ignored"]);

export const quoteMatchStatusSchema = z.enum(["exact", "normalized", "failed"]);

export const evidenceWindowSchema = z
  .object({
    id: evidenceWindowIdSchema,
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema.optional(),
    messageIds: z.array(messageIdSchema).min(1),
    policyVersion: z.string().min(1),
    participantPersonIds: z.array(personIdSchema),
    unresolvedSpeakerLabels: z.array(z.string().min(1)),
    startTimestamp: isoDateTimeStringSchema,
    endTimestamp: isoDateTimeStringSchema,
    buildReason: evidenceWindowBuildReasonV8Schema,
    overlapGroupId: z.string().min(1).optional(),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const candidateEvidenceItemSchema = z
  .object({
    messageId: messageIdSchema,
    quote: z.string().min(1)
  })
  .strict();

export const candidateObservationScopeHintsSchema = z
  .object({
    topicLabel: z.string().min(1).optional(),
    counterpartSpeakerLabels: z.array(z.string().min(1)).optional(),
    situationLabel: z.string().min(1).optional()
  })
  .strict();

export const candidateObservationSchema = z
  .object({
    claim: z.string().min(1),
    evidence: z.array(candidateEvidenceItemSchema).min(1),
    counterEvidence: z.array(candidateEvidenceItemSchema).optional(),
    scopeHints: candidateObservationScopeHintsSchema.optional()
  })
  .strict();

export const evidenceRefSchema = z
  .object({
    id: evidenceRefIdSchema,
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    evidenceWindowId: evidenceWindowIdSchema.optional(),
    canonicalMessageId: messageIdSchema,
    sourceMessageId: z.string().min(1),
    speakerPersonId: personIdSchema.optional(),
    timestamp: isoDateTimeStringSchema,
    quote: z.string().min(1),
    sourceSpan: sourceSpanSchema,
    quoteMatchStatus: quoteMatchStatusSchema,
    dedupeKey: z.string().min(1),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const observationScopeSchema = z
  .object({
    relationshipPersonId: personIdSchema.optional(),
    topicId: z.string().min(1).optional(),
    situationLabel: z.string().min(1).optional()
  })
  .strict();

export const observationRecordSchema = z
  .object({
    id: observationRecordIdSchema,
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    evidenceWindowId: evidenceWindowIdSchema,
    domain: personaDomainSchema,
    patternKey: personaPatternKeySchema,
    claim: z.string().min(1),
    evidenceRefIds: z.array(evidenceRefIdSchema).min(1),
    counterEvidenceRefIds: z.array(evidenceRefIdSchema),
    scope: observationScopeSchema.optional(),
    firstObservedAt: isoDateTimeStringSchema,
    lastObservedAt: isoDateTimeStringSchema,
    validationStatus: observationValidationStatusSchema,
    rejectionReason: z.string().min(1).optional(),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const personEvidenceIndexSchema = z
  .object({
    id: personEvidenceIndexIdSchema,
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    evidenceRefId: evidenceRefIdSchema,
    observationRecordId: observationRecordIdSchema.optional(),
    evidenceWindowId: evidenceWindowIdSchema,
    domain: personaDomainSchema.optional(),
    patternKey: personaPatternKeySchema.optional(),
    scope: observationScopeSchema.optional(),
    evidenceRole: evidenceRoleSchema,
    dedupeKey: z.string().min(1),
    bindingStatus: evidenceBindingStatusSchema,
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export type PersonaDomain = z.infer<typeof personaDomainSchema>;
export type PersonaPatternKey = z.infer<typeof personaPatternKeySchema>;
export type ObservationValidationStatus = z.infer<typeof observationValidationStatusSchema>;
export type EvidenceRole = z.infer<typeof evidenceRoleSchema>;
export type EvidenceBindingStatus = z.infer<typeof evidenceBindingStatusSchema>;
export type QuoteMatchStatus = z.infer<typeof quoteMatchStatusSchema>;
export type EvidenceWindow = z.infer<typeof evidenceWindowSchema>;
export type CandidateEvidenceItem = z.infer<typeof candidateEvidenceItemSchema>;
export type CandidateObservation = z.infer<typeof candidateObservationSchema>;
export type EvidenceRef = z.infer<typeof evidenceRefSchema>;
export type ObservationScope = z.infer<typeof observationScopeSchema>;
export type ObservationRecord = z.infer<typeof observationRecordSchema>;
export type PersonEvidenceIndex = z.infer<typeof personEvidenceIndexSchema>;
