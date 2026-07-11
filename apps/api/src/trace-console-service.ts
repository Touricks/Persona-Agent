// Trace Console API service for read-only audit views over persisted product traces.
//
// 087-A scope note: this service is strictly READ-ONLY. It performs SELECT-only reads over persisted
// product traces (TraceConsoleRepository / PersonaChatModelCallRepository read methods) plus read-only
// object gets over the ArtifactStore. It never writes DB rows or objects — the worker hook owns all writes.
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
  // 087-A: optional so existing fixtures that only need the SELECT-only trace views keep compiling; the
  // model-call read methods throw a typed readiness error when these are absent.
  personaChatModelCallRepository?: PersonaChatModelCallRepository;
  artifactStore?: ArtifactStore;
}

export class TraceConsoleService {
  private readonly traceConsoleRepository: TraceConsoleRepository;
  private readonly personaChatModelCallRepository: PersonaChatModelCallRepository | undefined;
  private readonly artifactStore: ArtifactStore | undefined;

  // Creates the Trace Console service with repository dependencies.
  constructor(dependencies: TraceConsoleServiceDependencies) {
    this.traceConsoleRepository = dependencies.traceConsoleRepository;
    this.personaChatModelCallRepository = dependencies.personaChatModelCallRepository;
    this.artifactStore = dependencies.artifactStore;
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

  // 087-A: lists the provider model-call reference rows for one Persona Chat user message, in call_seq
  // order (retrieval-loop rounds then final reply). SELECT-only; the large payload stays in the ArtifactStore.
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

  // 087-A: returns one model-call reference row plus its lazily-loaded ArtifactStore payload. The object key
  // is reconstructed from the reference fields (never parsed from the opaque artifactUri). A dangling
  // reference — empty artifactUri (meta_only gate) or a missing object — degrades to HTTP 200 with
  // payload:null + reason:"payload_missing" instead of a 404, since the reference row itself exists.
  async getPersonaChatModelCallPayload(
    workspaceId: string,
    sessionId: string,
    userMessageId: string,
    modelCallId: string
  ): Promise<PersonaChatModelCallPayloadResponse> {
    const repository = this.requireModelCallRepository();
    const artifactStore = this.requireArtifactStore();
    let ref: PersonaChatModelCallRef | undefined;
    try {
      ref = await repository.getModelCallRef({ workspaceId, id: modelCallId });
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
    // Missing row, cross-workspace id, or a row that belongs to a different session/message than the URL
    // path all resolve to 404 — the reference truly is not addressable at this path.
    if (ref === undefined || ref.sessionId !== sessionId || ref.userMessageId !== userMessageId) {
      throw new ApiError(404, "CHAT_MODEL_CALL_NOT_FOUND", "Persona Chat model call was not found.");
    }

    if (ref.artifactUri === undefined || ref.artifactUri.length === 0) {
      return personaChatModelCallPayloadResponseSchema.parse({ ref, payload: null, reason: "payload_missing" });
    }

    const key = buildPersonaChatModelCallArtifactKey({
      workspaceId: ref.workspaceId,
      sessionId: ref.sessionId,
      userMessageId: ref.userMessageId,
      callSeq: ref.callSeq,
      callKind: ref.callKind,
      callId: ref.id
    });
    try {
      const object = await artifactStore.get(key);
      const payload = JSON.parse(Buffer.from(object.body).toString("utf8")) as Record<string, unknown>;
      return personaChatModelCallPayloadResponseSchema.parse({ ref, payload });
    } catch (error) {
      if (isArtifactNotFoundError(error)) {
        return personaChatModelCallPayloadResponseSchema.parse({ ref, payload: null, reason: "payload_missing" });
      }
      // A dangling reference (missing object) is not an error — it degrades to payload_missing above. Any
      // other ArtifactStore read/parse failure is a genuine server fault: surface a typed 502 rather than
      // leaking store internals or masquerading as a 404.
      throw new ApiError(
        502,
        "MODEL_CALL_PAYLOAD_READ_FAILED",
        "Persona Chat model-call payload could not be read from the artifact store."
      );
    }
  }

  // Resolves the model-call repository or returns a typed readiness error when unconfigured.
  private requireModelCallRepository(): PersonaChatModelCallRepository {
    if (this.personaChatModelCallRepository === undefined) {
      throw new ApiError(503, "API_DEPENDENCY_MISSING", "Persona Chat model-call repository is not configured.");
    }
    return this.personaChatModelCallRepository;
  }

  // Resolves the ArtifactStore or returns a typed readiness error when unconfigured.
  private requireArtifactStore(): ArtifactStore {
    if (this.artifactStore === undefined) {
      throw new ApiError(503, "API_DEPENDENCY_MISSING", "Artifact store is not configured.");
    }
    return this.artifactStore;
  }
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
