import { z } from "zod";

import { candidateObservationSchema } from "./evidence.js";

export const providerWindowOutputStatusSchema = z.enum([
  "ok",
  "no_signal",
  "not_applicable",
  "needs_cross_window_support",
  "insufficient_context"
]);

export const identityFactFieldSchema = z.enum(["display_name", "alias", "role", "organization", "known_context"]);

export const coreValueKeySchema = z.enum([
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

export const dialoguePatternKeySchema = z.enum([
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

export const decisionPatternKeySchema = z.enum([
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

export const relationshipPatternKeySchema = z.enum([
  "attitude",
  "trust",
  "closeness",
  "role_expectation",
  "interaction_pattern",
  "conflict_repair",
  "stage_change"
]);

export const topicPatternKeySchema = z.enum([
  "stance",
  "preference",
  "recurring_concern",
  "risk_boundary",
  "relevant_experience"
]);

const observationsByIdentityFactFieldSchema = z
  .object({
    display_name: z.array(candidateObservationSchema).optional(),
    alias: z.array(candidateObservationSchema).optional(),
    role: z.array(candidateObservationSchema).optional(),
    organization: z.array(candidateObservationSchema).optional(),
    known_context: z.array(candidateObservationSchema).optional()
  })
  .strict();

const observationsByCoreValueSchema = z
  .object({
    core_motivation: z.array(candidateObservationSchema).optional(),
    value_priority: z.array(candidateObservationSchema).optional(),
    tradeoff_preference: z.array(candidateObservationSchema).optional(),
    responsibility_boundary: z.array(candidateObservationSchema).optional(),
    truth_integrity_norm: z.array(candidateObservationSchema).optional(),
    relationship_norm: z.array(candidateObservationSchema).optional(),
    growth_learning_norm: z.array(candidateObservationSchema).optional(),
    risk_safety_norm: z.array(candidateObservationSchema).optional(),
    resource_time_norm: z.array(candidateObservationSchema).optional()
  })
  .strict();

const observationsByDialoguePatternSchema = z
  .object({
    directness: z.array(candidateObservationSchema).optional(),
    hedging: z.array(candidateObservationSchema).optional(),
    warmth: z.array(candidateObservationSchema).optional(),
    supportiveness: z.array(candidateObservationSchema).optional(),
    boundary: z.array(candidateObservationSchema).optional(),
    initiative: z.array(candidateObservationSchema).optional(),
    conflict_style: z.array(candidateObservationSchema).optional(),
    repair_style: z.array(candidateObservationSchema).optional(),
    evidence_orientation: z.array(candidateObservationSchema).optional(),
    emotional_disclosure: z.array(candidateObservationSchema).optional(),
    memory_usage: z.array(candidateObservationSchema).optional()
  })
  .strict();

const observationsByDecisionPatternSchema = z
  .object({
    problem_framing: z.array(candidateObservationSchema).optional(),
    decision_criteria: z.array(candidateObservationSchema).optional(),
    evidence_threshold: z.array(candidateObservationSchema).optional(),
    risk_handling: z.array(candidateObservationSchema).optional(),
    uncertainty_handling: z.array(candidateObservationSchema).optional(),
    tradeoff_style: z.array(candidateObservationSchema).optional(),
    responsibility_boundary: z.array(candidateObservationSchema).optional(),
    time_horizon: z.array(candidateObservationSchema).optional(),
    stakeholder_consideration: z.array(candidateObservationSchema).optional(),
    action_orientation: z.array(candidateObservationSchema).optional()
  })
  .strict();

const observationsByRelationshipPatternSchema = z
  .object({
    attitude: z.array(candidateObservationSchema).optional(),
    trust: z.array(candidateObservationSchema).optional(),
    closeness: z.array(candidateObservationSchema).optional(),
    role_expectation: z.array(candidateObservationSchema).optional(),
    interaction_pattern: z.array(candidateObservationSchema).optional(),
    conflict_repair: z.array(candidateObservationSchema).optional(),
    stage_change: z.array(candidateObservationSchema).optional()
  })
  .strict();

const observationsByTopicPatternSchema = z
  .object({
    stance: z.array(candidateObservationSchema).optional(),
    preference: z.array(candidateObservationSchema).optional(),
    recurring_concern: z.array(candidateObservationSchema).optional(),
    risk_boundary: z.array(candidateObservationSchema).optional(),
    relevant_experience: z.array(candidateObservationSchema).optional()
  })
  .strict();

export const coreWindowOutputSchema = z
  .object({
    status: providerWindowOutputStatusSchema,
    identityFactCandidates: observationsByIdentityFactFieldSchema.optional(),
    valueObservations: observationsByCoreValueSchema.optional(),
    missingContext: z.array(z.string().min(1)).optional()
  })
  .strict();

export const dialogueWindowOutputSchema = z
  .object({
    status: providerWindowOutputStatusSchema,
    dialoguePatterns: observationsByDialoguePatternSchema.optional(),
    missingContext: z.array(z.string().min(1)).optional()
  })
  .strict();

export const decisionWindowOutputSchema = z
  .object({
    status: providerWindowOutputStatusSchema,
    decisionPatterns: observationsByDecisionPatternSchema.optional(),
    missingContext: z.array(z.string().min(1)).optional()
  })
  .strict();

export const relationshipWindowOutputSchema = z
  .object({
    status: providerWindowOutputStatusSchema,
    relationshipPatterns: observationsByRelationshipPatternSchema.optional(),
    missingContext: z.array(z.string().min(1)).optional()
  })
  .strict();

export const topicWindowOutputSchema = z
  .object({
    status: providerWindowOutputStatusSchema,
    topicPatterns: observationsByTopicPatternSchema.optional(),
    originalTopicLabels: z.array(z.string().min(1)).optional(),
    missingContext: z.array(z.string().min(1)).optional()
  })
  .strict();

export const personaAnswerProviderOutputSchema = z
  .object({
    answer: z.string().min(1),
    boundaryNotes: z.array(z.string().min(1))
  })
  .strict();

export const providerTraceRuntimeStatusSchema = z.enum(["parsed", "rejected", "failed"]);
export const providerTraceParseStatusSchema = z.enum(["schema_valid", "parse_rejected", "provider_failed"]);
export const providerTraceAuditStatusSchema = z.enum(["raw_stored", "raw_rejected", "error_only"]);
export const providerRuntimeFailureCodeSchema = z.enum([
  "provider_unavailable",
  "provider_timeout",
  "provider_unauthorized",
  "provider_contract_invalid",
  "provider_parse_rejected",
  "provider_trace_persistence_failed"
]);
export const providerFailureStateSchema = z
  .object({
    code: providerRuntimeFailureCodeSchema,
    message: z.string().min(1),
    recoverability: z.enum(["none", "retry"])
  })
  .strict();

export type ProviderWindowOutputStatus = z.infer<typeof providerWindowOutputStatusSchema>;
export type IdentityFactField = z.infer<typeof identityFactFieldSchema>;
export type CoreValueKey = z.infer<typeof coreValueKeySchema>;
export type DialoguePatternKey = z.infer<typeof dialoguePatternKeySchema>;
export type DecisionPatternKey = z.infer<typeof decisionPatternKeySchema>;
export type RelationshipPatternKey = z.infer<typeof relationshipPatternKeySchema>;
export type TopicPatternKey = z.infer<typeof topicPatternKeySchema>;
export type CoreWindowOutput = z.infer<typeof coreWindowOutputSchema>;
export type DialogueWindowOutput = z.infer<typeof dialogueWindowOutputSchema>;
export type DecisionWindowOutput = z.infer<typeof decisionWindowOutputSchema>;
export type RelationshipWindowOutput = z.infer<typeof relationshipWindowOutputSchema>;
export type TopicWindowOutput = z.infer<typeof topicWindowOutputSchema>;
export type PersonaAnswerProviderOutput = z.infer<typeof personaAnswerProviderOutputSchema>;
export type ProviderTraceRuntimeStatus = z.infer<typeof providerTraceRuntimeStatusSchema>;
export type ProviderTraceParseStatus = z.infer<typeof providerTraceParseStatusSchema>;
export type ProviderTraceAuditStatus = z.infer<typeof providerTraceAuditStatusSchema>;
export type ProviderRuntimeFailureCode = z.infer<typeof providerRuntimeFailureCodeSchema>;
export type ProviderFailureState = z.infer<typeof providerFailureStateSchema>;
