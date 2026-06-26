import type {
  BrandedId,
  CreateWorkspaceRequest,
  ErrorCode,
  Recoverability,
  SpeakerBindingInput,
  SubmitSpeakerBindingRequest,
  TimelineReviewResponse,
  UploadSourceDocumentRequest
} from "@persona-agent/contracts";
import {
  createId,
  createWorkspaceRequestSchema,
  createWorkspaceResponseSchema,
  submitSpeakerBindingResponseSchema,
  timelineReviewResponseSchema,
  uploadSourceDocumentResponseSchema,
  workspaceIdSchema
} from "@persona-agent/contracts";
import {
  InMemorySourceDocumentRepository,
  InMemorySpeakerBindingRepository,
  InMemoryWorkspaceRepository,
  RepositoryError,
  validateRequiredRoles,
  type SourceDocumentRepository,
  type SpeakerBindingRepository,
  type WorkspaceRepository
} from "@persona-agent/db";
import { normalizeTranscript } from "@persona-agent/persona-core";
import { normalizeOrientationAssumptions } from "@persona-agent/persona-core";

export class WorkspaceServiceError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
    readonly recoverability: Recoverability,
    readonly details: unknown[] = []
  ) {
    super(message);
    this.name = "WorkspaceServiceError";
  }
}

export interface WorkspaceRepositories {
  workspaces: WorkspaceRepository;
  sourceDocuments: SourceDocumentRepository;
  speakerBindings: SpeakerBindingRepository;
}

export interface WorkspaceService {
  createWorkspace(input: unknown): Promise<ReturnType<typeof createWorkspaceResponseSchema.parse>>;
  uploadSourceDocument(
    workspaceId: string,
    input: UploadSourceDocumentRequest
  ): Promise<ReturnType<typeof uploadSourceDocumentResponseSchema.parse>>;
  getTimeline(workspaceId: string): Promise<TimelineReviewResponse>;
  submitSpeakerBindings(
    workspaceId: string,
    input: SubmitSpeakerBindingRequest
  ): Promise<ReturnType<typeof submitSpeakerBindingResponseSchema.parse>>;
}

export function createInMemoryWorkspaceRepositories(): WorkspaceRepositories {
  return {
    workspaces: new InMemoryWorkspaceRepository(),
    sourceDocuments: new InMemorySourceDocumentRepository(),
    speakerBindings: new InMemorySpeakerBindingRepository()
  };
}

export function createWorkspaceService(repositories = createInMemoryWorkspaceRepositories()): WorkspaceService {
  return {
    async createWorkspace(input: unknown) {
      const parsed = createWorkspaceRequestSchema.parse(input) satisfies CreateWorkspaceRequest;
      const workspace = await repositories.workspaces.create(parsed);
      return createWorkspaceResponseSchema.parse({
        workspaceId: workspace.id,
        workflowStatus: workspace.workflowStatus,
        personalityDimensionSet: workspace.personalityDimensionSet,
        orientationAssumptions: normalizeOrientationAssumptions(workspace)
      });
    },

    async uploadSourceDocument(workspaceId: string, input: UploadSourceDocumentRequest) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      await mapRepositoryError(() => repositories.workspaces.get(parsedWorkspaceId));
      const sourceDocument = await mapRepositoryError(() => repositories.sourceDocuments.create(parsedWorkspaceId, input));
      await repositories.workspaces.updateStatus(parsedWorkspaceId, "source_uploaded");

      const normalized = normalizeTranscript({
        sourceDocumentId: sourceDocument.id,
        sourceKind: sourceDocument.sourceKind,
        text: sourceDocument.rawText
      });
      await repositories.sourceDocuments.saveTimeline(sourceDocument.id, normalized.messages, normalized.warnings);
      await repositories.workspaces.updateStatus(parsedWorkspaceId, "timeline_ready");

      return uploadSourceDocumentResponseSchema.parse({
        sourceDocumentId: sourceDocument.id,
        workflowStatus: "source_uploaded",
        normalizationJobId: createId("job")
      });
    },

    async getTimeline(workspaceId: string) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const workspace = await mapRepositoryError(() => repositories.workspaces.get(parsedWorkspaceId));
      const timeline = await mapRepositoryError(() => repositories.sourceDocuments.getTimelineForWorkspace(parsedWorkspaceId));

      return timelineReviewResponseSchema.parse({
        workspaceId: workspace.id,
        workflowStatus: "timeline_ready",
        sourceSpeakers: timeline.sourceSpeakers,
        messages: timeline.messages.map((message) => ({
          id: message.id,
          sequenceIndex: message.sequenceIndex,
          sourceSpeakerLabel: message.sourceSpeakerLabel,
          sourceText: message.sourceText,
          timestamp: message.timestamp,
          sourceStartOffset: message.sourceStartOffset,
          sourceEndOffset: message.sourceEndOffset,
          parseConfidence: message.parseConfidence,
          parseWarnings: message.parseWarnings
        })),
        warnings: timeline.warnings
      });
    },

    async submitSpeakerBindings(workspaceId: string, input: SubmitSpeakerBindingRequest) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      await mapRepositoryError(() => repositories.workspaces.get(parsedWorkspaceId));
      const timeline = await mapRepositoryError(() => repositories.sourceDocuments.getTimelineForWorkspace(parsedWorkspaceId));
      assertBindingSpeakersExist(input.bindings, timeline.sourceSpeakers);

      const roleValidation = validateRequiredRoles(input.bindings);
      if (!roleValidation.ok) {
        throw new WorkspaceServiceError(
          "binding_required",
          `Speaker binding requires ideal_role and user roles. Missing: ${roleValidation.missing.join(", ")}`,
          422,
          "bind_speakers",
          roleValidation.missing
        );
      }

      await repositories.speakerBindings.replaceForWorkspace(parsedWorkspaceId, input.bindings);
      await repositories.workspaces.updateStatus(parsedWorkspaceId, "binding_complete");

      return submitSpeakerBindingResponseSchema.parse({
        workflowStatus: "binding_complete",
        cardExtractionJobId: createId("job")
      });
    }
  };
}

function parseWorkspaceId(workspaceId: string): BrandedId<"ws"> {
  const parsed = workspaceIdSchema.safeParse(workspaceId);
  if (!parsed.success) {
    throw new WorkspaceServiceError("invalid_request", "Workspace id must be a ws_ prefixed id.", 400, "revise_input");
  }
  return parsed.data;
}

function assertBindingSpeakersExist(bindings: SpeakerBindingInput[], sourceSpeakers: string[]): void {
  const speakers = new Set(sourceSpeakers);
  const unknownSpeakers = bindings
    .map((binding) => binding.sourceSpeakerLabel)
    .filter((sourceSpeakerLabel) => !speakers.has(sourceSpeakerLabel));
  if (unknownSpeakers.length > 0) {
    throw new WorkspaceServiceError(
      "invalid_request",
      `Bindings reference unknown source speakers: ${unknownSpeakers.join(", ")}`,
      422,
      "revise_input",
      unknownSpeakers
    );
  }
}

async function mapRepositoryError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof RepositoryError) {
      if (error.code === "not_found") {
        throw new WorkspaceServiceError("not_found", error.message, 404, "revise_input");
      }
      throw new WorkspaceServiceError("internal_error", error.message, 500, "contact_support");
    }
    throw error;
  }
}
