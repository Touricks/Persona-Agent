// Source import API service for workspace creation, raw artifact storage, and canonical persistence.
import { randomUUID } from "node:crypto";
import {
  conversationSourceImportResponseSchema,
  createWorkspaceResponseSchema,
  type ConversationSourceImportRequest,
  type ConversationSourceImportResponse,
  type CreateWorkspaceResponse
} from "@persona-memory/contracts";
import { normalizeConversationSource, ConversationSourceNormalizationError } from "@persona-memory/persona-core";
import { sha256Hex, type ArtifactStore } from "@persona-memory/object-store";
import {
  SourceImportRepository,
  SourceImportRepositoryError,
  type PersistCanonicalMessageInput,
  type PersistSourceSpeakerInput
} from "@persona-memory/db";
import { ApiError } from "./errors";

export interface SourceImportServiceDependencies {
  repository: SourceImportRepository;
  artifactStore: ArtifactStore;
}

export class SourceImportService {
  private readonly repository: SourceImportRepository;
  private readonly artifactStore: ArtifactStore;

  // Creates the source import service with repository and artifact dependencies.
  constructor(dependencies: SourceImportServiceDependencies) {
    this.repository = dependencies.repository;
    this.artifactStore = dependencies.artifactStore;
  }

  // Creates a workspace through the repository and returns an API response DTO.
  async createWorkspace(displayName: string): Promise<CreateWorkspaceResponse> {
    const workspace = await this.repository.createWorkspace({ displayName });

    return createWorkspaceResponseSchema.parse({ workspace });
  }

  // Imports a conversation source for an existing workspace.
  async importConversationSource(
    workspaceId: string,
    request: ConversationSourceImportRequest
  ): Promise<ConversationSourceImportResponse> {
    await this.assertWorkspaceExists(workspaceId);
    const normalized = this.normalizeRequest(request);
    const sourceDocumentId = prefixedApiId("source");
    const filename = request.filename ?? defaultFilename(request.sourceFormat);
    const storageKey = buildSourceArtifactKey(workspaceId, sourceDocumentId, filename);
    const rawBytes = new TextEncoder().encode(request.rawText);
    const artifactReference = await this.artifactStore.put({
      key: storageKey,
      body: rawBytes,
      contentType: contentTypeForSourceFormat(request.sourceFormat)
    });

    try {
      const persisted = await this.repository.persistImportedSource({
        workspaceId,
        sourceDocumentId,
        sourceKind: request.sourceKind,
        filename,
        rawTextHash: `sha256:${sha256Hex(rawBytes)}`,
        storageUri: artifactReference.storageUri,
        retentionPolicy: request.retentionPolicy ?? "discard_after_successful_merge",
        parseStatus: normalized.qualityReport.status === "warning" ? "warning" : "parsed",
        lifecycleStatus: "staged",
        sourceManifest: {
          sourceFormat: request.sourceFormat,
          storageKey: artifactReference.storageKey,
          byteLength: artifactReference.byteLength,
          contentType: artifactReference.contentType
        },
        speakers: normalized.speakers.map(toPersistSourceSpeaker),
        messages: normalized.messages.map(toPersistCanonicalMessage),
        importQualityReport: normalized.qualityReport
      });

      return conversationSourceImportResponseSchema.parse({
        sourceDocument: persisted.sourceDocument,
        speakerCount: persisted.speakers.length,
        canonicalMessageCount: persisted.canonicalMessageCount,
        storageUri: persisted.storageUri,
        importQuality: persisted.importQuality
      });
    } catch (error) {
      await safelyDeleteArtifact(this.artifactStore, storageKey);
      throw mapSourceImportServiceError(error);
    }
  }

  // Confirms a workspace exists before writing source artifacts.
  private async assertWorkspaceExists(workspaceId: string): Promise<void> {
    const workspace = await this.repository.getWorkspaceById(workspaceId);
    if (workspace === undefined) {
      throw new ApiError(404, "WORKSPACE_NOT_FOUND", `Workspace '${workspaceId}' was not found.`);
    }
  }

  // Normalizes request text and maps parser failures into typed API errors.
  private normalizeRequest(request: ConversationSourceImportRequest): ReturnType<typeof normalizeConversationSource> {
    try {
      const input = {
        sourceFormat: request.sourceFormat,
        rawText: request.rawText
      };

      return normalizeConversationSource(
        request.filename === undefined ? input : { ...input, filename: request.filename }
      );
    } catch (error) {
      throw mapSourceImportServiceError(error);
    }
  }
}

// Converts normalizer speakers into repository insert inputs.
function toPersistSourceSpeaker(speaker: {
  sourceSpeakerLabel: string;
  sampleText?: string;
  messageCount: number;
}): PersistSourceSpeakerInput {
  const input: PersistSourceSpeakerInput = {
    sourceSpeakerLabel: speaker.sourceSpeakerLabel,
    messageCount: speaker.messageCount
  };

  if (speaker.sampleText !== undefined) {
    input.sampleText = speaker.sampleText;
  }

  return input;
}

// Converts normalizer messages into repository insert inputs.
function toPersistCanonicalMessage(message: {
  sourceMessageId: string;
  orderIndex: number;
  timestamp?: Date;
  sourceSpeakerLabel: string;
  text: string;
  replyTo: string[];
  sourceSpan: Record<string, unknown>;
  parserQuality: "exact" | "normalized" | "warning";
  messageType: "human_message" | "system_message" | "attachment_marker" | "unknown";
}): PersistCanonicalMessageInput {
  const input: PersistCanonicalMessageInput = {
    sourceMessageId: message.sourceMessageId,
    orderIndex: message.orderIndex,
    sourceSpeakerLabel: message.sourceSpeakerLabel,
    text: message.text,
    replyTo: message.replyTo,
    sourceSpan: message.sourceSpan,
    parserQuality: message.parserQuality,
    messageType: message.messageType
  };

  if (message.timestamp !== undefined) {
    input.timestamp = message.timestamp;
  }

  return input;
}

// Maps known source import errors to public API errors.
function mapSourceImportServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof ConversationSourceNormalizationError) {
    return new ApiError(400, "SOURCE_IMPORT_PARSE_ERROR", error.message);
  }

  if (error instanceof SourceImportRepositoryError && error.code === "WORKSPACE_NOT_FOUND") {
    return new ApiError(404, "WORKSPACE_NOT_FOUND", error.message);
  }

  throw error;
}

// Generates API-orchestration ids for rows persisted by this service.
function prefixedApiId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// Builds a safe ArtifactStore key for raw source text.
function buildSourceArtifactKey(workspaceId: string, sourceDocumentId: string, filename: string): string {
  return `workspaces/${workspaceId}/sources/${sourceDocumentId}/${sanitizeFilename(filename)}`;
}

// Removes path and unsafe characters from user-supplied upload filenames.
function sanitizeFilename(filename: string): string {
  const leaf = filename.split(/[\\/]/u).at(-1) ?? defaultFilename("feishu_text");
  const cleaned = leaf.replace(/[^A-Za-z0-9._-]+/gu, "_").replace(/^_+|_+$/gu, "");

  return cleaned.length > 0 ? cleaned : defaultFilename("feishu_text");
}

// Chooses the stored filename when a request omits one.
function defaultFilename(sourceFormat: ConversationSourceImportRequest["sourceFormat"]): string {
  return sourceFormat === "canonical_jsonl" ? "conversation.jsonl" : "conversation.txt";
}

// Chooses source text content type metadata for stored artifacts.
function contentTypeForSourceFormat(sourceFormat: ConversationSourceImportRequest["sourceFormat"]): string {
  return sourceFormat === "canonical_jsonl" ? "application/x-ndjson; charset=utf-8" : "text/plain; charset=utf-8";
}

// Deletes a just-written artifact while preserving the original import error when cleanup fails.
async function safelyDeleteArtifact(artifactStore: ArtifactStore, storageKey: string): Promise<void> {
  try {
    await artifactStore.delete(storageKey);
  } catch {
    return;
  }
}
