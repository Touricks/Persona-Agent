import type { PersonaDocument } from "@persona-agent/contracts";

export interface RetrievePersonaAnswerEvidenceInput {
  personaDocument: PersonaDocument;
  question: string;
}

export interface PersonaAnswerRetrieval {
  personaCommitId: PersonaDocument["personaCommitId"];
  retrievedPatternIds: string[];
  retrievedEvidenceRefIds: string[];
  evidenceGapIds: string[];
}

export function retrievePersonaAnswerEvidence(input: RetrievePersonaAnswerEvidenceInput): PersonaAnswerRetrieval {
  const identityFacts = input.personaDocument.coreProfile.identityFacts.filter(
    (fact) => fact.assertionEvidenceRefIds.length > 0
  );
  const retrievedPatternIds = identityFacts.map((fact, index) => fact.id ?? `identity_fact_${index}`);
  const retrievedEvidenceRefIds = [
    ...new Set(identityFacts.flatMap((fact) => [...fact.assertionEvidenceRefIds, ...(fact.confirmationEvidenceRefIds ?? [])]))
  ].sort((left, right) => left.localeCompare(right));

  return {
    personaCommitId: input.personaDocument.personaCommitId,
    retrievedPatternIds,
    retrievedEvidenceRefIds,
    evidenceGapIds: input.personaDocument.evidenceGaps.map((gap) => gap.id)
  };
}
