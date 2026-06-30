// Repository for workspace creation and transactional source import persistence.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  importQualityReportSchema,
  sourceDocumentSchema,
  sourceSpeakerSchema,
  workspaceRecordSchema,
  type ConversationSourceKind,
  type ImportQualityPayload,
  type ImportQualityReport,
  type SourceDocument,
  type SourceRetentionPolicy,
  type SourceSpeaker,
  type WorkspaceRecord
} from "@persona-memory/contracts";

export type SourceImportRepositoryErrorCode = "WORKSPACE_NOT_FOUND";

export interface CreateWorkspaceInput {
  displayName: string;
  workspaceId?: string;
}

export interface PersistSourceSpeakerInput {
  sourceSpeakerLabel: string;
  sampleText?: string;
  messageCount: number;
}

export interface PersistCanonicalMessageInput {
  sourceMessageId: string;
  orderIndex: number;
  timestamp?: Date;
  sourceSpeakerLabel: string;
  text: string;
  replyTo: string[];
  sourceSpan: Record<string, unknown>;
  parserQuality?: "exact" | "normalized" | "warning";
  messageType: "human_message" | "system_message" | "attachment_marker" | "unknown";
}

export interface PersistImportedSourceInput {
  workspaceId: string;
  sourceDocumentId?: string;
  sourceKind: ConversationSourceKind;
  filename?: string;
  rawTextHash: string;
  storageUri: string;
  retentionPolicy: SourceRetentionPolicy;
  parseStatus: "parsed" | "warning";
  lifecycleStatus: "staged" | "building" | "merged" | "discarded" | "failed";
  sourceManifest: Record<string, unknown>;
  speakers: PersistSourceSpeakerInput[];
  messages: PersistCanonicalMessageInput[];
  importQualityReport: ImportQualityPayload;
}

export interface PersistImportedSourceResult {
  sourceDocument: SourceDocument;
  speakers: SourceSpeaker[];
  canonicalMessageCount: number;
  importQuality: ImportQualityReport;
  storageUri: string;
}

export interface SourceImportRowCounts {
  sourceDocuments: number;
  sourceSpeakers: number;
  canonicalMessages: number;
  importQualityReports: number;
}

interface WorkspaceRow {
  id: string;
  displayName: string;
  createdAt: Date;
  updatedAt: Date;
}

interface SourceDocumentRow {
  id: string;
  workspaceId: string;
  sourceKind: ConversationSourceKind;
  filename: string | null;
  rawTextHash: string;
  retentionPolicy: SourceRetentionPolicy;
  parseStatus: "pending" | "parsed" | "warning" | "failed";
  lifecycleStatus: "staged" | "building" | "merged" | "discarded" | "failed";
  createdAt: Date;
}

interface SourceSpeakerRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerLabel: string;
  sampleText: string | null;
  messageCount: number;
  createdAt: Date;
}

interface ImportQualityReportRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  report: ImportQualityPayload;
  createdAt: Date;
}

export class SourceImportRepositoryError extends Error {
  readonly code: SourceImportRepositoryErrorCode;

  // Creates a typed repository error for API mapping.
  constructor(code: SourceImportRepositoryErrorCode, message: string) {
    super(message);
    this.name = "SourceImportRepositoryError";
    this.code = code;
  }
}

export class SourceImportRepository {
  private readonly pool: Pool;

  // Creates a repository backed by a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Creates a workspace row and returns the durable record.
  async createWorkspace(input: CreateWorkspaceInput): Promise<WorkspaceRecord> {
    const id = input.workspaceId ?? prefixedId("workspace");
    const result = await this.pool.query<WorkspaceRow>(
      `INSERT INTO workspaces (id, display_name)
       VALUES ($1, $2)
       RETURNING id, display_name AS "displayName", created_at AS "createdAt", updated_at AS "updatedAt"`,
      [id, input.displayName]
    );

    return mapWorkspaceRow(requiredFirstRow(result.rows, "workspace insert"));
  }

  // Reads a workspace by id when it exists.
  async getWorkspaceById(workspaceId: string): Promise<WorkspaceRecord | undefined> {
    const result = await this.pool.query<WorkspaceRow>(
      `SELECT id, display_name AS "displayName", created_at AS "createdAt", updated_at AS "updatedAt"
         FROM workspaces
        WHERE id = $1`,
      [workspaceId]
    );
    const row = result.rows[0];

    return row === undefined ? undefined : mapWorkspaceRow(row);
  }

  // Persists source document, speakers, canonical messages, and import quality in one transaction.
  async persistImportedSource(input: PersistImportedSourceInput): Promise<PersistImportedSourceResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.assertWorkspaceExists(client, input.workspaceId);
      const sourceDocument = await this.insertSourceDocument(client, input);
      const speakers = await this.insertSourceSpeakers(client, input.workspaceId, sourceDocument.id, input.speakers);
      await this.insertCanonicalMessages(client, input.workspaceId, sourceDocument.id, input.messages);
      const importQuality = await this.insertImportQualityReport(
        client,
        input.workspaceId,
        sourceDocument.id,
        input.importQualityReport
      );
      await client.query("COMMIT");

      return {
        sourceDocument,
        speakers,
        canonicalMessageCount: input.messages.length,
        importQuality,
        storageUri: input.storageUri
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Counts imported source rows for integration assertions.
  async countSourceRows(sourceDocumentId: string): Promise<SourceImportRowCounts> {
    const result = await this.pool.query<SourceImportRowCounts>(
      `SELECT
         (SELECT count(*)::int FROM source_documents WHERE id = $1) AS "sourceDocuments",
         (SELECT count(*)::int FROM source_speakers WHERE source_document_id = $1) AS "sourceSpeakers",
         (SELECT count(*)::int FROM canonical_conversation_messages WHERE source_document_id = $1) AS "canonicalMessages",
         (SELECT count(*)::int FROM import_quality_reports WHERE source_document_id = $1) AS "importQualityReports"`,
      [sourceDocumentId]
    );

    return requiredFirstRow(result.rows, "source row count");
  }

  // Ensures source imports fail with a typed error before foreign-key failures.
  private async assertWorkspaceExists(client: PoolClient, workspaceId: string): Promise<void> {
    const result = await client.query<{ id: string }>("SELECT id FROM workspaces WHERE id = $1", [workspaceId]);
    if (result.rows[0] === undefined) {
      throw new SourceImportRepositoryError("WORKSPACE_NOT_FOUND", `Workspace '${workspaceId}' was not found.`);
    }
  }

  // Inserts source document metadata and raw artifact ownership.
  private async insertSourceDocument(client: PoolClient, input: PersistImportedSourceInput): Promise<SourceDocument> {
    const sourceDocumentId = input.sourceDocumentId ?? prefixedId("source");
    const result = await client.query<SourceDocumentRow>(
      `INSERT INTO source_documents
         (id, workspace_id, source_kind, filename, raw_text_hash, storage_uri, retention_policy, parse_status, lifecycle_status, source_manifest)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       RETURNING
         id,
         workspace_id AS "workspaceId",
         source_kind AS "sourceKind",
         filename,
         raw_text_hash AS "rawTextHash",
         retention_policy AS "retentionPolicy",
         parse_status AS "parseStatus",
         lifecycle_status AS "lifecycleStatus",
         created_at AS "createdAt"`,
      [
        sourceDocumentId,
        input.workspaceId,
        input.sourceKind,
        input.filename ?? null,
        input.rawTextHash,
        input.storageUri,
        input.retentionPolicy,
        input.parseStatus,
        input.lifecycleStatus,
        JSON.stringify(input.sourceManifest)
      ]
    );

    return mapSourceDocumentRow(requiredFirstRow(result.rows, "source document insert"));
  }

  // Inserts source-local speaker summaries.
  private async insertSourceSpeakers(
    client: PoolClient,
    workspaceId: string,
    sourceDocumentId: string,
    speakers: PersistSourceSpeakerInput[]
  ): Promise<SourceSpeaker[]> {
    const rows: SourceSpeaker[] = [];
    for (const speaker of speakers) {
      const result = await client.query<SourceSpeakerRow>(
        `INSERT INTO source_speakers
           (id, workspace_id, source_document_id, source_speaker_label, sample_text, message_count)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING
           id,
           workspace_id AS "workspaceId",
           source_document_id AS "sourceDocumentId",
           source_speaker_label AS "sourceSpeakerLabel",
           sample_text AS "sampleText",
           message_count AS "messageCount",
           created_at AS "createdAt"`,
        [
          prefixedId("source_speaker"),
          workspaceId,
          sourceDocumentId,
          speaker.sourceSpeakerLabel,
          speaker.sampleText ?? null,
          speaker.messageCount
        ]
      );
      rows.push(mapSourceSpeakerRow(requiredFirstRow(result.rows, "source speaker insert")));
    }

    return rows;
  }

  // Inserts canonical conversation message rows.
  private async insertCanonicalMessages(
    client: PoolClient,
    workspaceId: string,
    sourceDocumentId: string,
    messages: PersistCanonicalMessageInput[]
  ): Promise<void> {
    for (const message of messages) {
      await client.query(
        `INSERT INTO canonical_conversation_messages
           (id, workspace_id, source_document_id, source_message_id, order_index, timestamp, source_speaker_label, text, reply_to, source_span, parser_quality, message_type)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12)`,
        [
          prefixedId("canonical_message"),
          workspaceId,
          sourceDocumentId,
          message.sourceMessageId,
          message.orderIndex,
          message.timestamp ?? null,
          message.sourceSpeakerLabel,
          message.text,
          JSON.stringify(message.replyTo),
          JSON.stringify(message.sourceSpan),
          message.parserQuality ?? null,
          message.messageType
        ]
      );
    }
  }

  // Inserts the parser/import quality report for trace reconstruction.
  private async insertImportQualityReport(
    client: PoolClient,
    workspaceId: string,
    sourceDocumentId: string,
    report: ImportQualityPayload
  ): Promise<ImportQualityReport> {
    const result = await client.query<ImportQualityReportRow>(
      `INSERT INTO import_quality_reports (id, workspace_id, source_document_id, report)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING
         id,
         workspace_id AS "workspaceId",
         source_document_id AS "sourceDocumentId",
         report,
         created_at AS "createdAt"`,
      [prefixedId("import_quality"), workspaceId, sourceDocumentId, JSON.stringify(report)]
    );

    return mapImportQualityReportRow(requiredFirstRow(result.rows, "import quality insert"));
  }
}

// Generates repository-owned ids with stable semantic prefixes.
function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// Returns the first row or fails loudly for impossible empty RETURNING results.
function requiredFirstRow<Row>(rows: Row[], context: string): Row {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`Expected ${context} to return a row.`);
  }

  return row;
}

// Maps a PostgreSQL workspace row into the public workspace DTO.
function mapWorkspaceRow(row: WorkspaceRow): WorkspaceRecord {
  return workspaceRecordSchema.parse({
    id: row.id,
    displayName: row.displayName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

// Maps a PostgreSQL source document row into the public source DTO.
function mapSourceDocumentRow(row: SourceDocumentRow): SourceDocument {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceKind: row.sourceKind,
    rawTextHash: row.rawTextHash,
    retentionPolicy: row.retentionPolicy,
    parseStatus: row.parseStatus,
    lifecycleStatus: row.lifecycleStatus,
    createdAt: row.createdAt.toISOString()
  };

  return sourceDocumentSchema.parse(row.filename === null ? dto : { ...dto, filename: row.filename });
}

// Maps a PostgreSQL source speaker row into the public source speaker DTO.
function mapSourceSpeakerRow(row: SourceSpeakerRow): SourceSpeaker {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentId: row.sourceDocumentId,
    sourceSpeakerLabel: row.sourceSpeakerLabel,
    messageCount: row.messageCount,
    createdAt: row.createdAt.toISOString()
  };

  return sourceSpeakerSchema.parse(row.sampleText === null ? dto : { ...dto, sampleText: row.sampleText });
}

// Maps a PostgreSQL import quality row into the public import quality DTO.
function mapImportQualityReportRow(row: ImportQualityReportRow): ImportQualityReport {
  return importQualityReportSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentId: row.sourceDocumentId,
    report: row.report,
    createdAt: row.createdAt.toISOString()
  });
}
