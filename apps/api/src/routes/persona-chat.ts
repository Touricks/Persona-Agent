// Persona Chat routes for workspace-scoped session creation.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  sendPersonaChatMessageRequestSchema,
  type PersonaChatMessageContextResponse,
  type PersonaChatMessageListResponse,
  type PersonaChatResponseStatus,
  type PersonaChatSessionDetailResponse,
  type PersonaChatSessionListResponse,
  type SendPersonaChatMessageRequest,
  type SendPersonaChatMessageResponse,
  startPersonaChatSessionRequestSchema,
  type StartPersonaChatSessionRequest,
  type StartPersonaChatSessionResponse
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { PersonaChatService } from "../persona-chat-service";
import type { WorkspaceService } from "../workspace-service";
import { registerZodRoute } from "../zod-route";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;

const workspaceSessionParamsSchema = z
  .object({
    workspaceId: z.string().min(1),
    sessionId: z.string().min(1)
  })
  .strict();

type WorkspaceSessionParams = z.infer<typeof workspaceSessionParamsSchema>;

const workspaceSessionMessageParamsSchema = z
  .object({
    workspaceId: z.string().min(1),
    sessionId: z.string().min(1),
    userMessageId: z.string().min(1)
  })
  .strict();

type WorkspaceSessionMessageParams = z.infer<typeof workspaceSessionMessageParamsSchema>;

// Registers Persona Chat session routes.
export function registerPersonaChatRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  personaChatService: PersonaChatService | undefined
): void {
  registerZodRoute<Record<string, never>, StartPersonaChatSessionRequest, StartPersonaChatSessionResponse, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/persona-chat/sessions",
      operationId: "startPersonaChatSession",
      summary: "Start a Persona Chat session",
      tags: ["persona-chat"],
      responseDescription: "Started Persona Chat session",
      paramsSchema: workspaceParamsSchema,
      bodySchema: startPersonaChatSessionRequestSchema,
      // Starts a durable Persona Chat session and marks the HTTP response as created.
      handler: async ({ params, body, request, reply }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        const response = await requirePersonaChatService(personaChatService).startSession(params.workspaceId, body);
        reply.status(201);
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, PersonaChatSessionListResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/persona-chat/sessions",
      operationId: "listPersonaChatSessions",
      summary: "List Persona Chat sessions",
      tags: ["persona-chat"],
      responseDescription: "Workspace Persona Chat sessions",
      paramsSchema: workspaceParamsSchema,
      // Lists durable Persona Chat sessions for a workspace.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requirePersonaChatService(personaChatService).listSessions(params.workspaceId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, PersonaChatSessionDetailResponse, WorkspaceSessionParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId",
      operationId: "getPersonaChatSessionDetail",
      summary: "Get Persona Chat session detail",
      tags: ["persona-chat"],
      responseDescription: "Persona Chat session detail",
      paramsSchema: workspaceSessionParamsSchema,
      // Reads one durable Persona Chat session detail.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requirePersonaChatService(personaChatService).getSessionDetail(params.workspaceId, params.sessionId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, PersonaChatMessageListResponse, WorkspaceSessionParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages",
      operationId: "listPersonaChatMessages",
      summary: "List Persona Chat messages",
      tags: ["persona-chat"],
      responseDescription: "Persona Chat messages",
      paramsSchema: workspaceSessionParamsSchema,
      // Lists immutable messages for one Persona Chat session.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requirePersonaChatService(personaChatService).listMessages(params.workspaceId, params.sessionId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, SendPersonaChatMessageRequest, SendPersonaChatMessageResponse, WorkspaceSessionParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages",
      operationId: "sendPersonaChatMessage",
      summary: "Send a Persona Chat user message",
      tags: ["persona-chat"],
      responseDescription: "Persisted Persona Chat user message and queued response intent",
      paramsSchema: workspaceSessionParamsSchema,
      bodySchema: sendPersonaChatMessageRequestSchema,
      // Persists a user message and returns the queued response intent.
      handler: async ({ params, body, request, reply }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        const response = await requirePersonaChatService(personaChatService).sendMessage(params.workspaceId, params.sessionId, body);
        reply.status(202);
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, PersonaChatResponseStatus, WorkspaceSessionMessageParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages/:userMessageId/response-status",
      operationId: "getPersonaChatResponseStatus",
      summary: "Get Persona Chat response status",
      tags: ["persona-chat"],
      responseDescription: "Persona Chat response generation status",
      paramsSchema: workspaceSessionMessageParamsSchema,
      // Reads durable reply-generation status for one user message.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requirePersonaChatService(personaChatService).getResponseStatus(params.workspaceId, params.sessionId, params.userMessageId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, PersonaChatMessageContextResponse, WorkspaceSessionMessageParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages/:userMessageId/context",
      operationId: "getPersonaChatMessageContext",
      summary: "Get Persona Chat business context for one user message",
      tags: ["persona-chat"],
      responseDescription: "Persona Chat reply state and memory-domain context without Trace payloads",
      paramsSchema: workspaceSessionMessageParamsSchema,
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requirePersonaChatService(personaChatService).getMessageContext(params.workspaceId, params.sessionId, params.userMessageId);
      }
    },
    routes
  );
}

// Resolves the configured Persona Chat service or returns a typed readiness error.
function requirePersonaChatService(personaChatService: PersonaChatService | undefined): PersonaChatService {
  if (personaChatService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Persona Chat service is not configured.");
  }

  return personaChatService;
}

// Resolves the configured workspace service or returns a typed readiness error.
function requireWorkspaceServiceForAccessCheck(workspaceService: WorkspaceService | undefined): WorkspaceService {
  if (workspaceService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace service is not configured.");
  }

  return workspaceService;
}

// Resolves the authenticated user and asserts they own the workspace before any Persona Chat handler runs.
async function requireWorkspaceAccess(
  request: Parameters<typeof resolveAuthenticatedUserId>[0],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  workspaceId: string
): Promise<void> {
  const userId = await resolveAuthenticatedUserId(request, authContext);
  await requireWorkspaceOwnedByUser(requireWorkspaceServiceForAccessCheck(workspaceService), workspaceId, userId);
}
