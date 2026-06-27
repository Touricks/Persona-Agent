import type {
  NewCanonicalTimelineMessageRow,
  NewImportQualityReportRow,
  NewSourceDocumentRow,
  SourceDocumentRow,
  CanonicalTimelineMessageRow,
  ImportQualityReportRow
} from "../schema/import.js";
import type { NewQueueOutboxRow, QueueOutboxRow } from "../schema/queue.js";

export interface SaveImportedSourceInput {
  sourceDocument: NewSourceDocumentRow;
  timelineMessages: NewCanonicalTimelineMessageRow[];
  importQualityReport: NewImportQualityReportRow;
  outboxEntry: NewQueueOutboxRow;
}

export interface SaveNormalizedImportRowsInput {
  workspaceId: string;
  sourceDocumentId: string;
  timelineMessages: NewCanonicalTimelineMessageRow[];
  importQualityReport: NewImportQualityReportRow;
}

export interface ImportRepository {
  saveImportedSource(input: SaveImportedSourceInput): Promise<SourceDocumentRow>;
  saveNormalizedImportRows(input: SaveNormalizedImportRowsInput): Promise<void>;
  getSourceDocument(workspaceId: string, sourceDocumentId: string): Promise<SourceDocumentRow | null>;
  listTimelineMessages(workspaceId: string, sourceDocumentId: string): Promise<CanonicalTimelineMessageRow[]>;
  getImportQualityReport(workspaceId: string, sourceDocumentId: string): Promise<ImportQualityReportRow | null>;
  listOutboxEntries(workspaceId: string, sourceDocumentId: string): Promise<QueueOutboxRow[]>;
}
