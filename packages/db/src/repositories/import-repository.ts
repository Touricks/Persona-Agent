import type {
  NewCanonicalTimelineMessageRow,
  NewImportQualityReportRow,
  NewSourceDocumentRow,
  SourceDocumentRow,
  CanonicalTimelineMessageRow,
  ImportQualityReportRow
} from "../schema/import.js";

export interface SaveImportedSourceInput {
  sourceDocument: NewSourceDocumentRow;
  timelineMessages: NewCanonicalTimelineMessageRow[];
  importQualityReport: NewImportQualityReportRow;
}

export interface ImportRepository {
  saveImportedSource(input: SaveImportedSourceInput): Promise<SourceDocumentRow>;
  getSourceDocument(workspaceId: string, sourceDocumentId: string): Promise<SourceDocumentRow | null>;
  listTimelineMessages(workspaceId: string, sourceDocumentId: string): Promise<CanonicalTimelineMessageRow[]>;
  getImportQualityReport(workspaceId: string, sourceDocumentId: string): Promise<ImportQualityReportRow | null>;
}
