import type {
  BrandedId,
  CanonicalTimelineMessage,
  SourceKind,
  UploadSourceDocumentRequest
} from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

import { RepositoryError } from "./errors.js";

export interface SourceDocumentRecord {
  id: BrandedId<"src">;
  workspaceId: BrandedId<"ws">;
  fileName: string;
  sourceKind: SourceKind;
  rawTextRef: string;
  contentHash: string;
  uploadStatus: "source_uploaded" | "upload_failed";
  parseStatus: "timeline_normalizing" | "timeline_ready" | "timeline_failed";
  rawText: string;
  createdAt: Date;
}

export type TimelineMessageRecord = CanonicalTimelineMessage & {
  sourceDocumentId: BrandedId<"src">;
};

export interface TimelineReviewRecord {
  sourceDocument: SourceDocumentRecord;
  messages: TimelineMessageRecord[];
  sourceSpeakers: string[];
  warnings: string[];
}

export interface SourceDocumentRepository {
  create(workspaceId: BrandedId<"ws">, input: UploadSourceDocumentRequest): Promise<SourceDocumentRecord>;
  get(sourceDocumentId: BrandedId<"src">): Promise<SourceDocumentRecord>;
  latestForWorkspace(workspaceId: BrandedId<"ws">): Promise<SourceDocumentRecord>;
  saveTimeline(
    sourceDocumentId: BrandedId<"src">,
    messages: CanonicalTimelineMessage[],
    warnings: string[]
  ): Promise<TimelineReviewRecord>;
  getTimelineForWorkspace(workspaceId: BrandedId<"ws">): Promise<TimelineReviewRecord>;
}

export class InMemorySourceDocumentRepository implements SourceDocumentRepository {
  private readonly sourceDocuments = new Map<BrandedId<"src">, SourceDocumentRecord>();
  private readonly timelineMessages = new Map<BrandedId<"src">, TimelineMessageRecord[]>();
  private readonly timelineWarnings = new Map<BrandedId<"src">, string[]>();

  async create(workspaceId: BrandedId<"ws">, input: UploadSourceDocumentRequest): Promise<SourceDocumentRecord> {
    const id = createId("src");
    const sourceDocument: SourceDocumentRecord = {
      id,
      workspaceId,
      fileName: input.fileName,
      sourceKind: input.sourceKind,
      rawTextRef: `memory://${id}`,
      contentHash: await hashText(input.text),
      uploadStatus: "source_uploaded",
      parseStatus: "timeline_normalizing",
      rawText: input.text,
      createdAt: new Date()
    };
    this.sourceDocuments.set(id, sourceDocument);
    return sourceDocument;
  }

  async get(sourceDocumentId: BrandedId<"src">): Promise<SourceDocumentRecord> {
    const sourceDocument = this.sourceDocuments.get(sourceDocumentId);
    if (!sourceDocument) {
      throw new RepositoryError("not_found", `Source document not found: ${sourceDocumentId}`);
    }
    return sourceDocument;
  }

  async latestForWorkspace(workspaceId: BrandedId<"ws">): Promise<SourceDocumentRecord> {
    const matches = [...this.sourceDocuments.values()].filter((sourceDocument) => sourceDocument.workspaceId === workspaceId);
    const latest = matches.at(-1);
    if (!latest) {
      throw new RepositoryError("not_found", `No source document found for workspace: ${workspaceId}`);
    }
    return latest;
  }

  async saveTimeline(
    sourceDocumentId: BrandedId<"src">,
    messages: CanonicalTimelineMessage[],
    warnings: string[]
  ): Promise<TimelineReviewRecord> {
    const sourceDocument = await this.get(sourceDocumentId);
    const timelineMessages = messages.map((message) => ({
      ...message,
      sourceDocumentId
    }));
    const updatedSourceDocument = { ...sourceDocument, parseStatus: "timeline_ready" as const };
    this.sourceDocuments.set(sourceDocumentId, updatedSourceDocument);
    this.timelineMessages.set(sourceDocumentId, timelineMessages);
    this.timelineWarnings.set(sourceDocumentId, warnings);
    return this.toTimelineReview(updatedSourceDocument, timelineMessages, warnings);
  }

  async getTimelineForWorkspace(workspaceId: BrandedId<"ws">): Promise<TimelineReviewRecord> {
    const sourceDocument = await this.latestForWorkspace(workspaceId);
    const messages = this.timelineMessages.get(sourceDocument.id);
    if (!messages) {
      throw new RepositoryError("not_found", `Timeline not found for workspace: ${workspaceId}`);
    }
    return this.toTimelineReview(sourceDocument, messages, this.timelineWarnings.get(sourceDocument.id) ?? []);
  }

  private toTimelineReview(
    sourceDocument: SourceDocumentRecord,
    messages: TimelineMessageRecord[],
    warnings: string[]
  ): TimelineReviewRecord {
    return {
      sourceDocument,
      messages,
      sourceSpeakers: [...new Set(messages.map((message) => message.sourceSpeakerLabel))],
      warnings
    };
  }
}

async function hashText(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
