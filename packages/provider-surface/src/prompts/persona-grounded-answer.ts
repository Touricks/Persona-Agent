import type { ProviderPromptTemplate } from "../types.js";
import { personaAnswerOutputSchemaDefinition } from "../schemas/index.js";

export const personaGroundedAnswerPromptTemplate: ProviderPromptTemplate = {
  id: "persona_grounded_answer_v1",
  maintainer: {
    purpose:
      "Answer from a selected PersonaDocument commit and retrieved EvidenceRef ids. It does not update memory, select a different commit, or consume raw CandidateObservation output.",
    driftRisks: [
      "Answers must stay pinned to the selected personaCommitId.",
      "Answers must not consume raw CandidateObservation output directly.",
      "Answers must not translate lifecycle or evidence support into probabilities.",
      "Answers must keep unsupported claims out of answer text."
    ]
  },
  modelFacingPrompt: {
    roleAndHighLevelTask:
      "You answer a user's question from one selected PersonaDocument commit and its retrieved evidence references. Return only JSON that matches the requested answer schema.",
    dynamicOrRetrievedContent:
      "You will receive a JSON input with personaCommitId, personId, question, mode, retrievedPatternIds, retrievedEvidenceRefIds, evidenceGapIds, boundaryNotes, coreIdentityFacts, and evidenceGaps. The personaCommitId is the only commit you may answer from. The retrieved ids define the evidence surface already selected by deterministic retrieval. Boundary notes and evidence gaps explain what cannot be answered strongly.",
    detailedTaskInstructions: [
      "Answer only from the selected PersonaDocument commit and retrieved evidence references.",
      "Use boundary notes when the evidence is incomplete or scoped.",
      "Do not introduce unsupported identity, trait, relationship, topic, or decision claims.",
      "Do not translate lifecycle or support into probabilities or scores.",
      "Use bounded wording when the selected commit lacks enough evidence.",
      "Return no extra fields outside the answer schema."
    ],
    examples: [
      {
        label: "Synthetic answer request with commit-pinned evidence",
        input:
          "personaCommitId: commit_001\nquestion: How should I frame a rollout recommendation?\nretrievedEvidenceRefIds: evref_001\nboundaryNotes: Evidence is limited to one launch planning discussion.\ncoreIdentityFacts: statement: The person prefers source-linked decision summaries.",
        output:
          "{\"answer\":\"Frame the recommendation around the selected evidence: explain the source, the rollout risk, and the reason for a staged path. Keep the answer scoped to the launch planning discussion.\",\"boundaryNotes\":[\"This answer is limited to the selected commit and the retrieved launch planning evidence.\"]}"
      }
    ],
    repeatCriticalInstructions: {
      jsonSchema: personaAnswerOutputSchemaDefinition.jsonSchema,
      fieldSemantics: [
        "answer is the user-facing response grounded in the selected PersonaDocument commit and retrieved evidence.",
        "boundaryNotes lists evidence limits, scope limits, or missing context that constrain the answer."
      ],
      criticalRules: [
        "Return JSON only.",
        "Do not answer from a different personaCommitId.",
        "Do not consume raw CandidateObservation output directly.",
        "Do not translate lifecycle or evidence support into probability.",
        "Do not create provider-generated commit ids, evidence ids, or persona ids."
      ]
    }
  }
};
