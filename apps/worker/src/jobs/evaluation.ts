import type { AnswerTrace, PersonaAnswer } from "@persona-agent/contracts";

export interface RunAnswerCommitCoverageEvaluationJobInput {
  workspaceId: string;
  answers: PersonaAnswer[];
  traces: AnswerTrace[];
}

export interface AnswerCommitCoverageEvaluationResult {
  workspaceId: string;
  answerCount: number;
  commitPinnedCount: number;
  traceMatchedCount: number;
  coverageRatio: number;
}

export function runAnswerCommitCoverageEvaluationJob(
  input: RunAnswerCommitCoverageEvaluationJobInput
): AnswerCommitCoverageEvaluationResult {
  const tracesById = new Map(input.traces.map((trace) => [trace.id, trace]));
  const commitPinnedCount = input.answers.filter((answer) => answer.personaCommitId.length > 0).length;
  const traceMatchedCount = input.answers.filter((answer) => {
    const trace = tracesById.get(answer.traceId);
    return trace?.personaCommitId === answer.personaCommitId;
  }).length;

  return {
    workspaceId: input.workspaceId,
    answerCount: input.answers.length,
    commitPinnedCount,
    traceMatchedCount,
    coverageRatio: input.answers.length === 0 ? 1 : traceMatchedCount / input.answers.length
  };
}
