// PersonaDocument and five-domain profile DTO schemas for PersonaMemory v10.
import { z } from "zod";
import { idStringSchema, strictContractObject } from "./core";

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

export const relationshipMemorySchema = strictContractObject({
  counterpartRoleId: idStringSchema,
  summary: z.string().min(1),
  knownFactsAboutCounterpart: z.array(profileFactSchema),
  interactionPatterns: z.array(profilePatternSchema),
  relationshipBoundaries: z.array(profilePatternSchema)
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
export type RelationshipMemory = z.infer<typeof relationshipMemorySchema>;
export type TopicMemory = z.infer<typeof topicMemorySchema>;
export type PersonaDocument = z.infer<typeof personaDocumentSchema>;

