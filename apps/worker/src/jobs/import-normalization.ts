import {
  importQualityReportSchema,
  importNormalizationJobPayloadSchema,
  type CanonicalTimelineMessage,
  type ImportNormalizationJobPayload
} from "@persona-agent/contracts";
import type { ImportRepository, NewCanonicalTimelineMessageRow, NewImportQualityReportRow } from "@persona-agent/db";
import { normalizeSourceImport, type NormalizedSourceImport } from "@persona-agent/persona-core";

export interface NormalizeImportJobInput {
  payload: ImportNormalizationJobPayload;
  rawText: string;
  filename?: string;
  language?: string;
  createdAt: string;
}

export interface ImportNormalizationDependencies {
  loadSourceText(payload: ImportNormalizationJobPayload): Promise<{
    rawText: string;
    filename?: string;
    language?: string;
  }>;
  saveNormalizedImport(result: NormalizedSourceImport): Promise<void>;
  now(): string;
}

export function normalizeImportJobInput(input: NormalizeImportJobInput): NormalizedSourceImport {
  const payload = importNormalizationJobPayloadSchema.parse(input.payload);
  return normalizeSourceImport({
    workspaceId: payload.workspaceId,
    sourceDocumentId: payload.sourceDocumentId,
    importFormat: payload.importFormat,
    rawText: input.rawText,
    createdAt: input.createdAt,
    ...(input.filename ? { filename: input.filename } : {}),
    ...(input.language ? { language: input.language } : {})
  });
}

export function createImportNormalizationHandler(dependencies: ImportNormalizationDependencies) {
  return async function importNormalizationHandler(payload: unknown): Promise<void> {
    const parsedPayload = importNormalizationJobPayloadSchema.parse(payload);
    const source = await dependencies.loadSourceText(parsedPayload);
    const result = normalizeImportJobInput({
      payload: parsedPayload,
      rawText: source.rawText,
      createdAt: dependencies.now(),
      ...(source.filename ? { filename: source.filename } : {}),
      ...(source.language ? { language: source.language } : {})
    });
    await dependencies.saveNormalizedImport(result);
  };
}

export function createImportNormalizationRepositoryDependencies(input: {
  importRepository: ImportRepository;
  now: () => string;
}): ImportNormalizationDependencies {
  return {
    async loadSourceText(payload) {
      const source = await input.importRepository.getSourceDocument(payload.workspaceId, payload.sourceDocumentId);
      if (!source) {
        throw new Error(`SourceDocument ${payload.sourceDocumentId} was not found for import normalization.`);
      }
      return {
        rawText: source.rawText,
        ...(source.filename ? { filename: source.filename } : {}),
        ...(source.language ? { language: source.language } : {})
      };
    },

    async saveNormalizedImport(result) {
      await input.importRepository.saveNormalizedImportRows({
        workspaceId: result.sourceDocument.workspaceId,
        sourceDocumentId: result.sourceDocument.id,
        timelineMessages: result.timelineMessages.map((message) =>
          toTimelineRow(result.sourceDocument.workspaceId, message)
        ),
        importQualityReport: toImportQualityRow(
          result.sourceDocument.workspaceId,
          result.sourceDocument.id,
          result.importQuality,
          result.sourceDocument.createdAt
        )
      });
    },

    now: input.now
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
