import type {
  EvidenceRefRow,
  EvidenceWindowRow,
  NewEvidenceRefRow,
  NewEvidenceWindowRow,
  NewObservationRecordRow,
  NewPersonEvidenceIndexRow,
  NewProviderTraceRow,
  ObservationRecordRow,
  PersonEvidenceIndexRow,
  ProviderTraceRow
} from "../schema/evidence.js";

export interface EvidenceRepository {
  saveEvidenceWindows(input: NewEvidenceWindowRow[]): Promise<EvidenceWindowRow[]>;
  saveProviderTrace(input: NewProviderTraceRow): Promise<ProviderTraceRow>;
  getProviderTrace(workspaceId: string, providerTraceId: string): Promise<ProviderTraceRow | null>;
  saveEvidenceRefs(input: NewEvidenceRefRow[]): Promise<EvidenceRefRow[]>;
  saveObservationRecord(input: NewObservationRecordRow): Promise<ObservationRecordRow>;
  savePersonEvidenceIndex(input: NewPersonEvidenceIndexRow[]): Promise<PersonEvidenceIndexRow[]>;
  listObservationRecords(workspaceId: string, personId: string): Promise<ObservationRecordRow[]>;
}
