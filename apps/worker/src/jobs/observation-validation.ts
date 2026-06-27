import type {
  CandidateObservation,
  CanonicalTimelineMessage,
  EvidenceWindow,
  PersonaDomain,
  PersonaPatternKey
} from "@persona-agent/contracts";
import { validateCandidateObservationEvidence } from "@persona-agent/persona-core";

export interface RunObservationValidationJobInput {
  workspaceId: string;
  sourceDocumentId: string;
  personId: string;
  evidenceWindow: EvidenceWindow;
  timeline: CanonicalTimelineMessage[];
  candidate: CandidateObservation;
  domain: PersonaDomain;
  patternKey: PersonaPatternKey;
  createdAt: string;
}

export function runObservationValidationJob(input: RunObservationValidationJobInput) {
  return validateCandidateObservationEvidence(input);
}
