import type {
  AnalysisLensRow,
  CorrectionMessageRow,
  NewAnalysisLensRow,
  NewCorrectionMessageRow,
  NewPersonRow,
  NewSpeakerBindingRow,
  PersonRow,
  SpeakerBindingRow
} from "../schema/identity.js";

export interface IdentityRepository {
  createPerson(input: NewPersonRow): Promise<PersonRow>;
  listPeople(workspaceId: string): Promise<PersonRow[]>;
  saveSpeakerBinding(input: NewSpeakerBindingRow): Promise<SpeakerBindingRow>;
  listSpeakerBindings(workspaceId: string, sourceDocumentId: string): Promise<SpeakerBindingRow[]>;
  createAnalysisLens(input: NewAnalysisLensRow): Promise<AnalysisLensRow>;
  saveCorrectionMessage(input: NewCorrectionMessageRow): Promise<CorrectionMessageRow>;
}
