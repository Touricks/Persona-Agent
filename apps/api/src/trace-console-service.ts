// Trace Console API service for read-only audit views over persisted product traces.
import { Buffer } from "node:buffer";
import {
  buildPersonaChatModelCallArtifactKey,
  personaChatModelCallListResponseSchema,
  personaChatModelCallPayloadResponseSchema,
  traceConsoleChatDetailResponseSchema,
  traceConsoleOverviewResponseSchema,
  traceConsoleProfileBuildDetailResponseSchema,
  type PersonaChatModelCallListResponse,
  type PersonaChatModelCallPayloadResponse,
  type PersonaChatModelCallRef,
  type TraceConsoleChatDetailResponse,
  type TraceConsoleOverviewResponse,
  type TraceConsoleProfileBuildDetailResponse
} from "@persona-memory/contracts";
import { PersonaChatModelCallRepository, TraceConsoleRepository, TraceConsoleRepositoryError } from "@persona-memory/db";
import { isArtifactNotFoundError, type ArtifactStore } from "@persona-memory/object-store";
import { ApiError } from "./errors";

export interface TraceConsoleServiceDependencies {
  traceConsoleRepository: TraceConsoleRepository;
  // 094 slice 2: 087-A model-call reference reads + payload blob store. Optional so tests that only
  // exercise the pre-existing overview/detail reads can omit them; the model-call methods fail with a
  // typed readiness error when unconfigured rather than throwing an untyped null-deref.
  personaChatModelCallRepository?: PersonaChatModelCallRepository;
  modelCallArtifactStore?: ArtifactStore;
}

export class TraceConsoleService {
  private readonly traceConsoleRepository: TraceConsoleRepository;
  private readonly personaChatModelCallRepository: PersonaChatModelCallRepository | undefined;
  private readonly modelCallArtifactStore: ArtifactStore | undefined;

  // Creates the Trace Console service with repository dependencies.
  constructor(dependencies: TraceConsoleServiceDependencies) {
    this.traceConsoleRepository = dependencies.traceConsoleRepository;
    this.personaChatModelCallRepository = dependencies.personaChatModelCallRepository;
    this.modelCallArtifactStore = dependencies.modelCallArtifactStore;
  }

  // Reads workspace-level Trace Console summaries.
  async getWorkspaceTraceOverview(workspaceId: string, limit?: number): Promise<TraceConsoleOverviewResponse> {
    try {
      const response = await this.traceConsoleRepository.getWorkspaceTraceOverview(
        limit === undefined ? { workspaceId } : { workspaceId, limit }
      );

      return traceConsoleOverviewResponseSchema.parse(response);
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
  }

  // Reads the detailed trace for one profile build run.
  async getProfileBuildTrace(workspaceId: string, profileBuildRunId: string): Promise<TraceConsoleProfileBuildDetailResponse> {
    try {
      const response = await this.traceConsoleRepository.getProfileBuildTrace({ workspaceId, profileBuildRunId });

      return traceConsoleProfileBuildDetailResponseSchema.parse(response);
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
  }

  // Reads the detailed trace for one Persona Chat session or user message.
  async getPersonaChatTrace(workspaceId: string, sessionId: string, userMessageId?: string): Promise<TraceConsoleChatDetailResponse> {
    try {
      const response = await this.traceConsoleRepository.getPersonaChatTrace(
        userMessageId === undefined ? { workspaceId, sessionId } : { workspaceId, sessionId, userMessageId }
      );

      return traceConsoleChatDetailResponseSchema.parse(response);
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
  }

  // Lists the 087-A provider model-call references for one Persona Chat user message (call_seq order:
  // retrieval-loop rounds then the final reply). Empty when the trace gate was off during the turn.
  async listPersonaChatModelCalls(
    workspaceId: string,
    sessionId: string,
    userMessageId: string
  ): Promise<PersonaChatModelCallListResponse> {
    const repository = this.requireModelCallRepository();
    try {
      const modelCalls = await repository.listModelCallRefs({ workspaceId, sessionId, userMessageId });

      return personaChatModelCallListResponseSchema.parse({ modelCalls });
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
  }

  // Reads one model-call reference plus its lazily-loaded redacted request/response payload blob. The
  // payload is null (reason=payload_missing) when the reference is dangling — meta_only gate, a degraded
  // "full" write whose ArtifactStore put failed, or an object since evicted — instead of a 404 for a real
  // reference row. A ref whose scope does not match the path resolves to a typed 404.
  async getPersonaChatModelCallPayload(
    workspaceId: string,
    sessionId: string,
    userMessageId: string,
    modelCallId: string
  ): Promise<PersonaChatModelCallPayloadResponse> {
    const repository = this.requireModelCallRepository();
    let ref: PersonaChatModelCallRef | undefined;
    try {
      ref = await repository.getModelCallRef({ workspaceId, id: modelCallId });
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
    if (ref === undefined || ref.sessionId !== sessionId || ref.userMessageId !== userMessageId) {
      throw new ApiError(404, "MODEL_CALL_NOT_FOUND", `Model call '${modelCallId}' was not found.`);
    }

    const payload = await this.readModelCallPayload(ref);

    return personaChatModelCallPayloadResponseSchema.parse(
      payload === undefined ? { ref, payload: null, reason: "payload_missing" } : { ref, payload }
    );
  }

  // Loads the model-call payload blob from the ArtifactStore, reconstructing the key from the reference
  // fields (single source of truth shared with the worker hook). Returns undefined on any missing/absent
  // artifact so the caller degrades gracefully instead of surfacing store internals.
  private async readModelCallPayload(ref: PersonaChatModelCallRef): Promise<Record<string, unknown> | undefined> {
    if (ref.artifactUri === undefined || this.modelCallArtifactStore === undefined) {
      return undefined;
    }
    const key = buildPersonaChatModelCallArtifactKey({
      workspaceId: ref.workspaceId,
      sessionId: ref.sessionId,
      userMessageId: ref.userMessageId,
      callSeq: ref.callSeq,
      callKind: ref.callKind
    });
    try {
      const object = await this.modelCallArtifactStore.get(key);
      const parsed: unknown = JSON.parse(Buffer.from(object.body).toString("utf8"));
      return isRecord(parsed) ? parsed : undefined;
    } catch (error) {
      if (isArtifactNotFoundError(error)) {
        return undefined;
      }
      throw new ApiError(502, "MODEL_CALL_PAYLOAD_READ_FAILED", "Model call payload could not be read from the artifact store.");
    }
  }

  // Resolves the configured model-call repository or a typed readiness error.
  private requireModelCallRepository(): PersonaChatModelCallRepository {
    if (this.personaChatModelCallRepository === undefined) {
      throw new ApiError(503, "API_DEPENDENCY_MISSING", "Persona Chat model-call trace repository is not configured.");
    }

    return this.personaChatModelCallRepository;
  }
}

// Narrows an unknown JSON value to a plain object payload.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Maps Trace Console repository failures into typed API errors.
function mapTraceConsoleServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof TraceConsoleRepositoryError) {
    if (
      error.code === "WORKSPACE_NOT_FOUND" ||
      error.code === "PROFILE_BUILD_RUN_NOT_FOUND" ||
      error.code === "CHAT_SESSION_NOT_FOUND" ||
      error.code === "CHAT_MESSAGE_NOT_FOUND"
    ) {
      return new ApiError(404, error.code, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  throw error;
}
