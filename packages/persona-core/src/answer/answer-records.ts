import { createHash } from "node:crypto";

import { answerTraceSchema, personaAnswerSchema, type AnswerMode, type PersonaDocument } from "@persona-agent/contracts";
import { planPersonaAnswer } from "./answer-policy.js";
import type { PersonaAnswerRetrieval } from "./evidence-retrieval.js";

export interface BuildPersonaAnswerRecordsInput {
  personaDocument: PersonaDocument;
  question: string;
  answer: string;
  requestedMode?: AnswerMode;
  retrieval: PersonaAnswerRetrieval;
  policyVersion: string;
  generatedAt: string;
}

export function buildPersonaAnswerRecords(input: BuildPersonaAnswerRecordsInput) {
  const plan = planPersonaAnswer({
    personaDocument: input.personaDocument,
    question: input.question,
    ...(input.requestedMode ? { requestedMode: input.requestedMode } : {}),
    retrievedPatternIds: input.retrieval.retrievedPatternIds,
    retrievedEvidenceRefIds: input.retrieval.retrievedEvidenceRefIds,
    policyVersion: input.policyVersion
  });
  const traceId = `trace_${stableHash(
    input.personaDocument.workspaceId,
    input.personaDocument.personaCommitId,
    input.question,
    input.policyVersion,
    plan.mode,
    plan.retrievedPatternIds.join(","),
    plan.retrievedEvidenceRefIds.join(","),
    plan.evidenceGapIds.join(",")
  )}`;
  const answerId = `ans_${stableHash(traceId, input.answer, input.generatedAt)}`;
  const trace = answerTraceSchema.parse({
    id: traceId,
    workspaceId: input.personaDocument.workspaceId,
    personaCommitId: input.personaDocument.personaCommitId,
    question: input.question,
    retrievedPatternIds: plan.retrievedPatternIds,
    retrievedEvidenceRefIds: plan.retrievedEvidenceRefIds,
    evidenceGapIds: plan.evidenceGapIds,
    boundaryNotes: plan.boundaryNotes,
    policyVersion: input.policyVersion,
    createdAt: input.generatedAt
  });
  const answer = personaAnswerSchema.parse({
    id: answerId,
    workspaceId: input.personaDocument.workspaceId,
    personId: input.personaDocument.personId,
    personaCommitId: input.personaDocument.personaCommitId,
    question: input.question,
    mode: plan.mode,
    answer: input.answer,
    traceId: trace.id,
    generatedAt: input.generatedAt
  });

  return { answer, trace, plan };
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 24);
}
