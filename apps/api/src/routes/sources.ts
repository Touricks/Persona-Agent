import type { Hono } from "hono";
import {
  canonicalInputMessageSchema,
  canonicalTimelineMessageSchema,
  importQualityReportSchema,
  sourceDocumentSchema,
  sourceImportRequestSchema,
  sourceImportResponseSchema,
  type CanonicalTimelineMessage,
  type SourceDocument
} from "@persona-agent/contracts";
import {
  createPostgresImportRepository,
  getDb,
  runCoreMigrations,
  type ImportRepository,
  type NewCanonicalTimelineMessageRow,
  type NewImportQualityReportRow,
  type NewQueueOutboxRow,
  type NewSourceDocumentRow
} from "@persona-agent/db";
import { createLocalTraceWriter, type LocalTraceWriter } from "@persona-agent/local-trace";
import { deriveSuggestedSpeakerBindings, normalizeSourceImport } from "@persona-agent/persona-core";

import { readApiEnv } from "../env.js";
import { parseJson } from "../middleware/validation.js";

export interface SourceImportRouteDependencies {
  importRepository: ImportRepository;
  now: () => string;
  ensureReady?: () => Promise<void>;
  localTraceWriter?: LocalTraceWriter;
  getLocalTraceWriter?: () => Promise<LocalTraceWriter>;
}

export interface SourceRouteOptions {
  sourceImport?: SourceImportRouteDependencies;
}

export function createDefaultSourceImportDependencies(): SourceImportRouteDependencies {
  const env = readApiEnv();
  const database = getDb(env.databaseUrl);
  let ready: Promise<void> | undefined;
  let localTraceWriter: Promise<LocalTraceWriter> | undefined;
  return {
    importRepository: createPostgresImportRepository(database),
    now: () => new Date().toISOString(),
    ensureReady: () => {
      ready ??= runCoreMigrations(database);
      return ready;
    },
    getLocalTraceWriter: () => {
      localTraceWriter ??= createLocalTraceWriter(env.localTrace);
      return localTraceWriter;
    }
  };
}

export function mountSourceRoutes(app: Hono, options: SourceRouteOptions = {}): void {
  const dependencies = options.sourceImport ?? createDefaultSourceImportDependencies();

  app.post("/api/workspaces/:workspaceId/sources", async (c) => {
    const parsed = await parseJson(c, sourceImportRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    try {
      await dependencies.ensureReady?.();
      const workspaceId = c.req.param("workspaceId");
      const result = normalizeSourceImport({
        workspaceId,
        importFormat: parsed.data.importFormat,
        rawText: parsed.data.rawText,
        createdAt: dependencies.now(),
        ...(parsed.data.filename ? { filename: parsed.data.filename } : {}),
        ...(parsed.data.language ? { language: parsed.data.language } : {})
      });

      await dependencies.importRepository.saveImportedSource({
        sourceDocument: toSourceDocumentRow(result.sourceDocument, parsed.data.rawText),
        timelineMessages: result.timelineMessages.map((message) => toTimelineRow(workspaceId, message)),
        importQualityReport: toImportQualityRow(workspaceId, result.sourceDocument.id, result.importQuality, result.sourceDocument.createdAt),
        outboxEntry: toImportOutboxRow({
          workspaceId,
          sourceDocumentId: result.sourceDocument.id,
          importFormat: parsed.data.importFormat,
          createdAt: result.sourceDocument.createdAt
        })
      });

      const persistedSource = await dependencies.importRepository.getSourceDocument(workspaceId, result.sourceDocument.id);
      const persistedTimeline = await dependencies.importRepository.listTimelineMessages(workspaceId, result.sourceDocument.id);
      const persistedQuality = await dependencies.importRepository.getImportQualityReport(workspaceId, result.sourceDocument.id);

      if (!persistedSource || !persistedQuality) {
        throw new Error("Imported source readback failed.");
      }

      const sourceDocument = sourceDocumentFromRow(persistedSource);
      const timelineMessages = persistedTimeline.map(timelineFromRow);
      const importQuality = importQualityReportSchema.parse(persistedQuality.report);
      const traceWriter = dependencies.localTraceWriter ?? (await dependencies.getLocalTraceWriter?.());
      if (traceWriter) {
        await traceWriter.writeDialogueSnapshot({
          timestamp: result.sourceDocument.createdAt,
          workspaceId,
          sourceDocumentId: sourceDocument.id,
          importFormat: sourceDocument.importFormat,
          parser: "parser-v1",
          sourceHash: sourceDocument.rawTextHash,
          status: "normalized",
          source: {
            importFormat: parsed.data.importFormat,
            ...(parsed.data.filename ? { filename: parsed.data.filename } : {}),
            ...(parsed.data.language ? { language: parsed.data.language } : {}),
            rawText: parsed.data.rawText
          },
          canonicalMessages: timelineMessages
        });
      }

      return c.json(
        sourceImportResponseSchema.parse({
          data: {
            sourceDocument,
            canonicalMessages: timelineMessages.map(canonicalInputFromTimeline),
            timelineMessages,
            importQuality,
            speakerBindings: deriveSuggestedSpeakerBindings({
              workspaceId,
              sourceDocumentId: sourceDocument.id,
              timeline: timelineMessages
            })
          }
        })
      );
    } catch (error) {
      throw mapImportRouteError(error);
    }
  });
}

function toSourceDocumentRow(sourceDocument: SourceDocument, rawText: string): NewSourceDocumentRow {
  return {
    id: sourceDocument.id,
    workspaceId: sourceDocument.workspaceId,
    filename: sourceDocument.filename ?? null,
    importFormat: sourceDocument.importFormat,
    rawText,
    rawTextHash: sourceDocument.rawTextHash,
    createdAt: new Date(sourceDocument.createdAt),
    language: sourceDocument.language ?? null,
    parseStatus: sourceDocument.parseStatus,
    mergeStatus: sourceDocument.mergeStatus,
    mergedCommitId: sourceDocument.mergedCommitId ?? null
  };
}

function toTimelineRow(workspaceId: string, message: CanonicalTimelineMessage): NewCanonicalTimelineMessageRow {
  return {
    id: message.id,
    workspaceId,
    sourceDocumentId: message.sourceDocumentId,
    sourceMessageId: message.sourceMessageId,
    orderIndex: message.orderIndex,
    timestamp: new Date(message.timestamp),
    sourceSpeakerLabel: message.sourceSpeakerLabel,
    text: message.text,
    replyTo: message.replyTo,
    sourceSpan: message.sourceSpan,
    parserQuality: message.parserQuality ?? null,
    threadId: message.threadId ?? null,
    messageType: message.messageType
  };
}

function toImportQualityRow(
  workspaceId: string,
  sourceDocumentId: string,
  report: unknown,
  createdAt: string
): NewImportQualityReportRow {
  const parsed = importQualityReportSchema.parse(report);
  return {
    sourceDocumentId,
    workspaceId,
    status: parsed.status,
    report: parsed,
    createdAt: new Date(createdAt)
  };
}

function toImportOutboxRow(input: {
  workspaceId: string;
  sourceDocumentId: string;
  importFormat: "feishu_txt" | "jsonl";
  createdAt: string;
}): NewQueueOutboxRow {
  const jobId = `import:${input.sourceDocumentId}:parser-v1`;
  return {
    id: `outbox_${input.sourceDocumentId}_import_normalization_v1`,
    workspaceId: input.workspaceId,
    sourceDocumentId: input.sourceDocumentId,
    queueName: "import-normalization",
    jobId,
    payload: {
      workspaceId: input.workspaceId,
      sourceDocumentId: input.sourceDocumentId,
      importFormat: input.importFormat,
      parserPolicyVersion: "parser-v1"
    },
    status: "pending",
    attempts: 0,
    createdAt: new Date(input.createdAt),
    updatedAt: new Date(input.createdAt)
  };
}

function sourceDocumentFromRow(row: {
  id: string;
  workspaceId: string;
  filename: string | null;
  importFormat: string;
  rawTextHash: string;
  createdAt: Date;
  language: string | null;
  parseStatus: string;
  mergeStatus: string;
  mergedCommitId: string | null;
}): SourceDocument {
  return sourceDocumentSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    ...(row.filename ? { filename: row.filename } : {}),
    importFormat: row.importFormat,
    rawTextHash: row.rawTextHash,
    createdAt: row.createdAt.toISOString(),
    ...(row.language ? { language: row.language } : {}),
    parseStatus: row.parseStatus,
    mergeStatus: row.mergeStatus,
    ...(row.mergedCommitId ? { mergedCommitId: row.mergedCommitId } : {})
  });
}

function timelineFromRow(row: {
  id: string;
  sourceDocumentId: string;
  sourceMessageId: string;
  orderIndex: number;
  timestamp: Date;
  sourceSpeakerLabel: string;
  text: string;
  replyTo: unknown;
  sourceSpan: unknown;
  parserQuality: string | null;
  threadId: string | null;
  messageType: string;
}): CanonicalTimelineMessage {
  return canonicalTimelineMessageSchema.parse({
    id: row.id,
    sourceDocumentId: row.sourceDocumentId,
    sourceMessageId: row.sourceMessageId,
    orderIndex: row.orderIndex,
    timestamp: row.timestamp.toISOString(),
    sourceSpeakerLabel: row.sourceSpeakerLabel,
    text: row.text,
    replyTo: row.replyTo,
    sourceSpan: row.sourceSpan,
    ...(row.parserQuality ? { parserQuality: row.parserQuality } : {}),
    ...(row.threadId ? { threadId: row.threadId } : {}),
    messageType: row.messageType
  });
}

function canonicalInputFromTimeline(message: CanonicalTimelineMessage) {
  return canonicalInputMessageSchema.parse({
    message_id: message.sourceMessageId,
    timestamp: message.timestamp,
    speaker: message.sourceSpeakerLabel,
    text: message.text,
    reply_to: message.replyTo
  });
}

class DependencyUnavailableError extends Error {
  readonly code = "dependency_unavailable";
  readonly recoverability = "retry";
  readonly status = 503;

  constructor(message: string) {
    super(message);
  }
}

function mapImportRouteError(error: unknown): unknown {
  if (isDependencyUnavailable(error)) {
    return new DependencyUnavailableError("Postgres dependency is unavailable.");
  }
  return error;
}

function isDependencyUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const code = "code" in error ? String(error.code) : "";
  return ["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "57P01", "08006", "08001"].includes(code);
}
