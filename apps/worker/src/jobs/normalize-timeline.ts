import type { SourceDocumentRepository } from "@persona-agent/db";
import { normalizeTimelineJobPayloadSchema } from "@persona-agent/contracts";
import { normalizeTranscript } from "@persona-agent/persona-core";

export interface NormalizeTimelineJobDependencies {
  sourceDocuments: SourceDocumentRepository;
}

export interface NormalizeTimelineJobOutput {
  workspaceId: string;
  sourceDocumentId: string;
  status: "timeline_ready";
  messageCount: number;
  sourceSpeakers: string[];
  warnings: string[];
}

export async function runNormalizeTimelineJob(
  payload: unknown,
  dependencies: NormalizeTimelineJobDependencies
): Promise<NormalizeTimelineJobOutput> {
  const parsed = normalizeTimelineJobPayloadSchema.parse(payload);
  const sourceDocument = await dependencies.sourceDocuments.get(parsed.sourceDocumentId);
  const normalized = normalizeTranscript({
    sourceDocumentId: parsed.sourceDocumentId,
    sourceKind: sourceDocument.sourceKind,
    text: sourceDocument.rawText
  });

  await dependencies.sourceDocuments.saveTimeline(parsed.sourceDocumentId, normalized.messages, normalized.warnings);

  return {
    workspaceId: parsed.workspaceId,
    sourceDocumentId: parsed.sourceDocumentId,
    status: "timeline_ready",
    messageCount: normalized.messages.length,
    sourceSpeakers: normalized.sourceSpeakers,
    warnings: normalized.warnings
  };
}
