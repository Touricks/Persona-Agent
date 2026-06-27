import type { AnswerMode, PersonaDocument } from "@persona-agent/contracts";

export interface PlanPersonaAnswerInput {
  personaDocument: PersonaDocument;
  question: string;
  requestedMode?: AnswerMode;
  retrievedPatternIds: string[];
  retrievedEvidenceRefIds: string[];
  policyVersion: string;
}

export interface PersonaAnswerPlan {
  mode: AnswerMode;
  personaCommitId: PersonaDocument["personaCommitId"];
  retrievedPatternIds: string[];
  retrievedEvidenceRefIds: string[];
  evidenceGapIds: string[];
  boundaryNotes: string[];
  policyVersion: string;
}

export function planPersonaAnswer(input: PlanPersonaAnswerInput): PersonaAnswerPlan {
  const evidenceGapIds = input.personaDocument.evidenceGaps.map((gap) => gap.id);
  const hasEvidence = input.retrievedEvidenceRefIds.length > 0 && input.retrievedPatternIds.length > 0;

  if (!hasEvidence) {
    return {
      mode: "no_answer",
      personaCommitId: input.personaDocument.personaCommitId,
      retrievedPatternIds: [],
      retrievedEvidenceRefIds: [],
      evidenceGapIds,
      boundaryNotes: ["No answer is generated because the selected commit has no retrieved evidence for this question."],
      policyVersion: input.policyVersion
    };
  }

  if (evidenceGapIds.length > 0) {
    return {
      mode: "bounded",
      personaCommitId: input.personaDocument.personaCommitId,
      retrievedPatternIds: [...input.retrievedPatternIds],
      retrievedEvidenceRefIds: [...input.retrievedEvidenceRefIds],
      evidenceGapIds,
      boundaryNotes: [
        "The answer must stay within the selected commit and describe evidence gaps instead of adding unsupported claims."
      ],
      policyVersion: input.policyVersion
    };
  }

  const mode = input.requestedMode === "applied" || isAppliedQuestion(input.question) ? "applied" : "direct";
  return {
    mode,
    personaCommitId: input.personaDocument.personaCommitId,
    retrievedPatternIds: [...input.retrievedPatternIds],
    retrievedEvidenceRefIds: [...input.retrievedEvidenceRefIds],
    evidenceGapIds,
    boundaryNotes: [
      mode === "applied"
        ? "The answer may apply selected commit evidence to the user question while naming scope boundaries."
        : "The answer must state only what is directly supported by selected commit evidence."
    ],
    policyVersion: input.policyVersion
  };
}

function isAppliedQuestion(question: string): boolean {
  const normalized = question.toLowerCase();
  return normalized.includes("how should") || normalized.includes("apply") || normalized.includes("new situation");
}
