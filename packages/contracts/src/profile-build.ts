// Profile build DTO schemas for build scope, candidate observations, and merge patches.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  profileSectionSchema,
  strictContractObject
} from "./core";

export const profileBuildScopeSchema = strictContractObject({
  workspaceId: idStringSchema,
  sourceDocumentIds: z.array(idStringSchema),
  targetRoleIds: z.array(idStringSchema),
  contextRoleIds: z.array(idStringSchema),
  otherRoleIds: z.array(idStringSchema),
  policyVersion: z.string().min(1)
});

export const candidateEvidencePointerSchema = strictContractObject({
  messageId: z.string().min(1),
  quote: z.string().min(1),
  role: z.enum(["support", "counter"]).optional()
});

export const candidateScopeHintSchema = strictContractObject({
  topicLabel: z.string().min(1).optional(),
  counterpartSpeakerLabel: z.string().min(1).optional(),
  situationLabel: z.string().min(1).optional()
});

export const candidateObservationSchema = strictContractObject({
  claim: z.string().min(1),
  evidencePointers: z.array(candidateEvidencePointerSchema).min(1),
  scopeHint: candidateScopeHintSchema.optional()
});

export const profilePatchSignalSchema = strictContractObject({
  targetRoleHint: z.string().min(1),
  section: profileSectionSchema,
  observations: z.array(candidateObservationSchema).min(1),
  warnings: z.array(z.string().min(1)).optional()
});

export const profileMergePatchSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  targetRoleId: idStringSchema,
  verifiedSignalIds: z.array(idStringSchema),
  sectionPatchRefs: z.array(idStringSchema),
  warnings: z.array(z.string()),
  createdAt: isoDateTimeStringSchema
});

export type ProfileBuildScope = z.infer<typeof profileBuildScopeSchema>;
export type CandidateEvidencePointer = z.infer<typeof candidateEvidencePointerSchema>;
export type CandidateScopeHint = z.infer<typeof candidateScopeHintSchema>;
export type CandidateObservation = z.infer<typeof candidateObservationSchema>;
export type ProfilePatchSignal = z.infer<typeof profilePatchSignalSchema>;
export type ProfileMergePatch = z.infer<typeof profileMergePatchSchema>;

