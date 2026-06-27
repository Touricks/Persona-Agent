import type {
  AnswerEvidenceGapRow,
  AnswerTraceRow,
  NewAnswerEvidenceGapRow,
  NewAnswerTraceRow,
  NewPersonaAnswerRow,
  PersonaAnswerRow
} from "../schema/answers.js";

export interface SavePersonaAnswerInput {
  answer: NewPersonaAnswerRow;
  trace: NewAnswerTraceRow;
  evidenceGaps: NewAnswerEvidenceGapRow[];
}

export interface AnswerRepository {
  savePersonaAnswer(input: SavePersonaAnswerInput): Promise<{
    answer: PersonaAnswerRow;
    trace: AnswerTraceRow;
    evidenceGaps: AnswerEvidenceGapRow[];
  }>;
  getPersonaAnswer(workspaceId: string, answerId: string): Promise<PersonaAnswerRow | null>;
  getAnswerTrace(workspaceId: string, traceId: string): Promise<AnswerTraceRow | null>;
  listAnswersForCommit(workspaceId: string, personaCommitId: string): Promise<PersonaAnswerRow[]>;
}
