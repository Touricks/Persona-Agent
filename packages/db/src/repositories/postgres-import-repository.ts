import type { QueryResultRow } from "pg";

import type { DatabaseRuntime } from "../client.js";
import type {
  CanonicalTimelineMessageRow,
  ImportQualityReportRow,
  NewCanonicalTimelineMessageRow,
  NewImportQualityReportRow,
  NewSourceDocumentRow,
  SourceDocumentRow
} from "../schema/import.js";
import type { NewQueueOutboxRow, QueueOutboxRow } from "../schema/queue.js";
import type { ImportRepository } from "./import-repository.js";

export function createPostgresImportRepository(database: DatabaseRuntime): ImportRepository {
  return {
    async saveImportedSource(input) {
      const client = await database.pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `
            insert into workspaces (id, name, created_at, updated_at)
            values ($1, $1, $2, $2)
            on conflict (id) do update set updated_at = excluded.updated_at
          `,
          [input.sourceDocument.workspaceId, input.sourceDocument.createdAt]
        );
        await insertSourceDocument(client, input.sourceDocument);
        for (const message of input.timelineMessages) {
          await insertTimelineMessage(client, message);
        }
        await insertImportQuality(client, input.importQualityReport);
        await insertOutbox(client, input.outboxEntry);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }

      const source = await this.getSourceDocument(input.sourceDocument.workspaceId, input.sourceDocument.id);
      if (!source) {
        throw new Error("Imported source was not persisted.");
      }
      return source;
    },

    async saveNormalizedImportRows(input) {
      const client = await database.pool.connect();
      try {
        await client.query("begin");
        for (const message of input.timelineMessages) {
          await insertTimelineMessage(client, message);
        }
        await insertImportQuality(client, input.importQualityReport);
        await client.query(
          `
            update source_documents
            set parse_status = $3,
                merge_status = case when $3 = 'failed' then 'failed' else merge_status end
            where workspace_id = $1 and id = $2
          `,
          [input.workspaceId, input.sourceDocumentId, input.importQualityReport.status]
        );
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },

    async getSourceDocument(workspaceId, sourceDocumentId) {
      const result = await database.pool.query<SourceDocumentQueryRow>(
        `
          select id, workspace_id, filename, import_format, raw_text, raw_text_hash, created_at, language,
            parse_status, merge_status, merged_commit_id
          from source_documents
          where workspace_id = $1 and id = $2
        `,
        [workspaceId, sourceDocumentId]
      );
      return result.rows[0] ? mapSourceDocumentRow(result.rows[0]) : null;
    },

    async listTimelineMessages(workspaceId, sourceDocumentId) {
      const result = await database.pool.query<TimelineQueryRow>(
        `
          select id, workspace_id, source_document_id, source_message_id, order_index, timestamp,
            source_speaker_label, text, reply_to, source_span, parser_quality, thread_id, message_type
          from canonical_timeline_messages
          where workspace_id = $1 and source_document_id = $2
          order by order_index asc
        `,
        [workspaceId, sourceDocumentId]
      );
      return result.rows.map(mapTimelineRow);
    },

    async getImportQualityReport(workspaceId, sourceDocumentId) {
      const result = await database.pool.query<ImportQualityQueryRow>(
        `
          select source_document_id, workspace_id, status, report, created_at
          from import_quality_reports
          where workspace_id = $1 and source_document_id = $2
        `,
        [workspaceId, sourceDocumentId]
      );
      return result.rows[0] ? mapImportQualityRow(result.rows[0]) : null;
    },

    async listOutboxEntries(workspaceId, sourceDocumentId) {
      const result = await database.pool.query<QueueOutboxQueryRow>(
        `
          select id, workspace_id, source_document_id, queue_name, job_id, payload, status, attempts,
            last_error_code, last_error_message, published_at, created_at, updated_at
          from queue_outbox
          where workspace_id = $1 and source_document_id = $2
          order by created_at asc
        `,
        [workspaceId, sourceDocumentId]
      );
      return result.rows.map(mapOutboxRow);
    }
  };
}

async function insertSourceDocument(
  client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
  row: NewSourceDocumentRow
): Promise<void> {
  await client.query(
    `
      insert into source_documents (
        id, workspace_id, filename, import_format, raw_text, raw_text_hash, created_at,
        language, parse_status, merge_status, merged_commit_id
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      on conflict (id) do nothing
    `,
    [
      row.id,
      row.workspaceId,
      row.filename ?? null,
      row.importFormat,
      row.rawText,
      row.rawTextHash,
      row.createdAt,
      row.language ?? null,
      row.parseStatus,
      row.mergeStatus,
      row.mergedCommitId ?? null
    ]
  );
}

async function insertTimelineMessage(
  client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
  row: NewCanonicalTimelineMessageRow
): Promise<void> {
  await client.query(
    `
      insert into canonical_timeline_messages (
        id, workspace_id, source_document_id, source_message_id, order_index, timestamp,
        source_speaker_label, text, reply_to, source_span, parser_quality, thread_id, message_type
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      on conflict (id) do nothing
    `,
    [
      row.id,
      row.workspaceId,
      row.sourceDocumentId,
      row.sourceMessageId,
      row.orderIndex,
      row.timestamp,
      row.sourceSpeakerLabel,
      row.text,
      JSON.stringify(row.replyTo),
      JSON.stringify(row.sourceSpan),
      row.parserQuality ?? null,
      row.threadId ?? null,
      row.messageType
    ]
  );
}

async function insertImportQuality(
  client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
  row: NewImportQualityReportRow
): Promise<void> {
  await client.query(
    `
      insert into import_quality_reports (source_document_id, workspace_id, status, report, created_at)
      values ($1, $2, $3, $4, $5)
      on conflict (source_document_id) do update
      set status = excluded.status,
          report = excluded.report,
          created_at = excluded.created_at
    `,
    [row.sourceDocumentId, row.workspaceId, row.status, JSON.stringify(row.report), row.createdAt]
  );
}

async function insertOutbox(
  client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
  row: NewQueueOutboxRow
): Promise<void> {
  await client.query(
    `
      insert into queue_outbox (
        id, workspace_id, source_document_id, queue_name, job_id, payload, status, attempts,
        last_error_code, last_error_message, published_at, created_at, updated_at
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      on conflict (id) do nothing
    `,
    [
      row.id,
      row.workspaceId,
      row.sourceDocumentId ?? null,
      row.queueName,
      row.jobId,
      JSON.stringify(row.payload),
      row.status,
      row.attempts,
      row.lastErrorCode ?? null,
      row.lastErrorMessage ?? null,
      row.publishedAt ?? null,
      row.createdAt,
      row.updatedAt
    ]
  );
}

interface SourceDocumentQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  filename: string | null;
  import_format: string;
  raw_text: string;
  raw_text_hash: string;
  created_at: Date;
  language: string | null;
  parse_status: string;
  merge_status: string;
  merged_commit_id: string | null;
}

interface TimelineQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  source_document_id: string;
  source_message_id: string;
  order_index: number;
  timestamp: Date;
  source_speaker_label: string;
  text: string;
  reply_to: string[];
  source_span: CanonicalTimelineMessageRow["sourceSpan"];
  parser_quality: string | null;
  thread_id: string | null;
  message_type: string;
}

interface ImportQualityQueryRow extends QueryResultRow {
  source_document_id: string;
  workspace_id: string;
  status: string;
  report: ImportQualityReportRow["report"];
  created_at: Date;
}

interface QueueOutboxQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  source_document_id: string | null;
  queue_name: string;
  job_id: string;
  payload: QueueOutboxRow["payload"];
  status: string;
  attempts: number;
  last_error_code: string | null;
  last_error_message: string | null;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function mapSourceDocumentRow(row: SourceDocumentQueryRow): SourceDocumentRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    filename: row.filename,
    importFormat: row.import_format,
    rawText: row.raw_text,
    rawTextHash: row.raw_text_hash,
    createdAt: row.created_at,
    language: row.language,
    parseStatus: row.parse_status,
    mergeStatus: row.merge_status,
    mergedCommitId: row.merged_commit_id
  };
}

function mapTimelineRow(row: TimelineQueryRow): CanonicalTimelineMessageRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceDocumentId: row.source_document_id,
    sourceMessageId: row.source_message_id,
    orderIndex: row.order_index,
    timestamp: row.timestamp,
    sourceSpeakerLabel: row.source_speaker_label,
    text: row.text,
    replyTo: row.reply_to,
    sourceSpan: row.source_span,
    parserQuality: row.parser_quality,
    threadId: row.thread_id,
    messageType: row.message_type
  };
}

function mapImportQualityRow(row: ImportQualityQueryRow): ImportQualityReportRow {
  return {
    sourceDocumentId: row.source_document_id,
    workspaceId: row.workspace_id,
    status: row.status,
    report: row.report,
    createdAt: row.created_at
  };
}

function mapOutboxRow(row: QueueOutboxQueryRow): QueueOutboxRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceDocumentId: row.source_document_id,
    queueName: row.queue_name,
    jobId: row.job_id,
    payload: row.payload,
    status: row.status,
    attempts: row.attempts,
    lastErrorCode: row.last_error_code,
    lastErrorMessage: row.last_error_message,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
