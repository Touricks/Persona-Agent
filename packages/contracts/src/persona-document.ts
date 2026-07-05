// PersonaDocument and five-domain profile DTO schemas for PersonaMemory v10.
// B6a: relationship memory is file-style — append-only per-build `entries[]` per counterpart
// (paper characters/<who> analog; one entry per build, layered by import order). Old entries are
// never rewritten; opinion evolution lives as new entries coexisting with old ones.
import { z } from "zod";
import { idStringSchema, strictContractObject } from "./core";

// Persisted document version fingerprint. Bumped by the B6a relationship-v2 breaking change
// (persona-document.v10 rows were wiped pre-launch by migration 0007 — no compatibility shim).
export const personaDocumentVersion = "persona-document.v11";

export const profileFactSchema = strictContractObject({
  factId: idStringSchema,
  statement: z.string().min(1),
  sourceSummary: z.string().min(1).optional()
});

export const profilePatternSchema = strictContractObject({
  patternId: idStringSchema,
  summary: z.string().min(1),
  examples: z.array(z.string().min(1)).optional(),
  limits: z.array(z.string().min(1)).optional()
});

export const roleProfileSchema = strictContractObject({
  summary: z.string().min(1),
  identityFacts: z.array(profileFactSchema),
  valuesAndMotivations: z.array(profilePatternSchema),
  preferencesAndBoundaries: z.array(profilePatternSchema)
});

export const dialogueStyleProfileSchema = strictContractObject({
  summary: z.string().min(1),
  tonePatterns: z.array(profilePatternSchema),
  expressionPatterns: z.array(profilePatternSchema),
  repairAndBoundaryPatterns: z.array(profilePatternSchema)
});

export const decisionActionProfileSchema = strictContractObject({
  summary: z.string().min(1),
  goalPatterns: z.array(profilePatternSchema),
  tradeoffPatterns: z.array(profilePatternSchema),
  riskAndEvidencePatterns: z.array(profilePatternSchema)
});

// One append-only relationship entry produced by one build. entryId is deterministically derived
// from profileBuildRunId + counterpartRoleId (replay reproduces the same document hash);
// importOrdinal = previousDocument's max ordinal for the counterpart + 1 (pure function of the
// previous document — commitNumber is assigned at save time and therefore unusable, roadmap §7).
// summary is deterministically composed by the merge applicator, never model-authored, so the
// deterministic_fallback and llm paths stay structurally identical.
export const relationshipMemoryEntrySchema = strictContractObject({
  entryId: idStringSchema,
  importOrdinal: z.number().int().positive(),
  sourceDocumentIds: z.array(idStringSchema),
  summary: z.string().min(1),
  knownFactsAboutCounterpart: z.array(profileFactSchema),
  interactionPatterns: z.array(profilePatternSchema),
  relationshipBoundaries: z.array(profilePatternSchema)
});

// File-style per-counterpart relationship memory: currentSummary is derived deterministically from
// the newest entry plus an entry-count tail note (a model sectionSummary may optionally override it
// through the changed-section guard); entries are append-only and never rewritten by later builds.
export const relationshipMemorySchema = strictContractObject({
  counterpartRoleId: idStringSchema,
  currentSummary: z.string().min(1),
  entries: z.array(relationshipMemoryEntrySchema).min(1)
});

export const topicMemorySchema = strictContractObject({
  topicKey: z.string().min(1),
  normalizedTopic: z.string().min(1),
  summary: z.string().min(1),
  stanceOrPreference: z.array(profilePatternSchema),
  ongoingThreads: z.array(profilePatternSchema)
});

export const personaDocumentSchema = strictContractObject({
  workspaceId: idStringSchema,
  targetRoleId: idStringSchema,
  personaCommitId: idStringSchema,
  roleProfile: roleProfileSchema,
  dialogueStyleProfile: dialogueStyleProfileSchema,
  decisionActionProfile: decisionActionProfileSchema,
  relationshipMemories: z.array(relationshipMemorySchema),
  topicMemories: z.array(topicMemorySchema)
});

export type ProfileFact = z.infer<typeof profileFactSchema>;
export type ProfilePattern = z.infer<typeof profilePatternSchema>;
export type RoleProfile = z.infer<typeof roleProfileSchema>;
export type DialogueStyleProfile = z.infer<typeof dialogueStyleProfileSchema>;
export type DecisionActionProfile = z.infer<typeof decisionActionProfileSchema>;
export type RelationshipMemoryEntry = z.infer<typeof relationshipMemoryEntrySchema>;
export type RelationshipMemory = z.infer<typeof relationshipMemorySchema>;
export type TopicMemory = z.infer<typeof topicMemorySchema>;
export type PersonaDocument = z.infer<typeof personaDocumentSchema>;

