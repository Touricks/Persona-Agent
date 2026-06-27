import {
  importNormalizationJobPayloadSchema,
  type ImportNormalizationJobPayload
} from "@persona-agent/contracts";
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
