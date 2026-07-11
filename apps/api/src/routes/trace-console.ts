// Trace Console routes for read-only persisted audit views.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type {
  PersonaChatModelCallListResponse,
  PersonaChatModelCallPayloadResponse,
  TraceConsoleChatDetailResponse,
  TraceConsoleOverviewResponse,
  TraceConsoleProfileBuildDetailResponse
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { TraceConsoleService } from "../trace-console-service";
import type { WorkspaceService } from "../workspace-service";
import { registerZodRoute } from "../zod-route";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

const profileBuildParamsSchema = workspaceParamsSchema
  .extend({
    profileBuildRunId: z.string().min(1)
  })
  .strict();

const chatSessionParamsSchema = workspaceParamsSchema
  .extend({
    sessionId: z.string().min(1)
  })
  .strict();

const chatMessageParamsSchema = chatSessionParamsSchema
  .extend({
    userMessageId: z.string().min(1)
  })
  .strict();

const chatModelCallParamsSchema = chatMessageParamsSchema
  .extend({
    modelCallId: z.string().min(1)
  })
  .strict();

const traceOverviewQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional()
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;
type ProfileBuildParams = z.infer<typeof profileBuildParamsSchema>;
type ChatSessionParams = z.infer<typeof chatSessionParamsSchema>;
type ChatMessageParams = z.infer<typeof chatMessageParamsSchema>;
type ChatModelCallParams = z.infer<typeof chatModelCallParamsSchema>;
type TraceOverviewQuery = z.infer<typeof traceOverviewQuerySchema>;

// Registers read-only Trace Console routes.
export function registerTraceConsoleRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  traceConsoleService: TraceConsoleService | undefined
): void {
  registerZodRoute<TraceOverviewQuery, Record<string, never>, TraceConsoleOverviewResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/trace",
      operationId: "getWorkspaceTraceOverview",
      summary: "Read workspace Trace Console overview",
      tags: ["trace"],
      responseDescription: "Workspace trace overview",
      paramsSchema: workspaceParamsSchema,
      querySchema: traceOverviewQuerySchema,
      // Reads workspace trace summaries without creating product rows.
      handler: async ({ params, query, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireTraceConsoleService(traceConsoleService).getWorkspaceTraceOverview(params.workspaceId, query.limit);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, TraceConsoleProfileBuildDetailResponse, ProfileBuildParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId",
      operationId: "getProfileBuildTrace",
      summary: "Read a profile build Trace Console detail",
      tags: ["trace", "profile-builds"],
      responseDescription: "Profile build trace detail",
      paramsSchema: profileBuildParamsSchema,
      // Reads profile build trace details without creating product rows.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireTraceConsoleService(traceConsoleService).getProfileBuildTrace(params.workspaceId, params.profileBuildRunId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, TraceConsoleChatDetailResponse, ChatSessionParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/trace/chat/:sessionId",
      operationId: "getPersonaChatSessionTrace",
      summary: "Read a Persona Chat session Trace Console detail",
      tags: ["trace", "chat"],
      responseDescription: "Persona Chat session trace detail",
      paramsSchema: chatSessionParamsSchema,
      // Reads Persona Chat session trace details without creating product rows.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireTraceConsoleService(traceConsoleService).getPersonaChatTrace(params.workspaceId, params.sessionId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, TraceConsoleChatDetailResponse, ChatMessageParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId",
      operationId: "getPersonaChatMessageTrace",
      summary: "Read a Persona Chat user-message Trace Console detail",
      tags: ["trace", "chat"],
      responseDescription: "Persona Chat user-message trace detail",
      paramsSchema: chatMessageParamsSchema,
      // Reads Persona Chat message trace details without creating product rows.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireTraceConsoleService(traceConsoleService).getPersonaChatTrace(params.workspaceId, params.sessionId, params.userMessageId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, PersonaChatModelCallListResponse, ChatMessageParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId/model-calls",
      operationId: "listPersonaChatModelCalls",
      summary: "List Persona Chat provider model-call reference rows for a user message",
      tags: ["trace", "chat"],
      responseDescription: "Persona Chat provider model-call reference rows",
      paramsSchema: chatMessageParamsSchema,
      // Reads model-call reference rows (SELECT-only); the large payload stays in the ArtifactStore.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireTraceConsoleService(traceConsoleService).listPersonaChatModelCalls(
          params.workspaceId,
          params.sessionId,
          params.userMessageId
        );
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, PersonaChatModelCallPayloadResponse, ChatModelCallParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId/model-calls/:modelCallId",
      operationId: "getPersonaChatModelCallPayload",
      summary: "Read one Persona Chat provider model-call reference row plus its lazily-loaded payload",
      tags: ["trace", "chat"],
      responseDescription: "Persona Chat provider model-call reference row and payload",
      paramsSchema: chatModelCallParamsSchema,
      // Reads one reference row plus its ArtifactStore payload (read-only get); dangling refs return
      // payload:null + reason:"payload_missing" rather than a 404.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireTraceConsoleService(traceConsoleService).getPersonaChatModelCallPayload(
          params.workspaceId,
          params.sessionId,
          params.userMessageId,
          params.modelCallId
        );
      }
    },
    routes
  );
}

// Resolves the configured Trace Console service or returns a typed readiness error.
function requireTraceConsoleService(traceConsoleService: TraceConsoleService | undefined): TraceConsoleService {
  if (traceConsoleService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Trace Console service is not configured.");
  }

  return traceConsoleService;
}

// Resolves the configured workspace service or returns a typed readiness error.
function requireWorkspaceServiceForAccessCheck(workspaceService: WorkspaceService | undefined): WorkspaceService {
  if (workspaceService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace service is not configured.");
  }

  return workspaceService;
}

// Resolves the authenticated user and asserts they own the workspace before any Trace Console handler runs.
async function requireWorkspaceAccess(
  request: Parameters<typeof resolveAuthenticatedUserId>[0],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  workspaceId: string
): Promise<void> {
  const userId = await resolveAuthenticatedUserId(request, authContext);
  await requireWorkspaceOwnedByUser(requireWorkspaceServiceForAccessCheck(workspaceService), workspaceId, userId);
}
