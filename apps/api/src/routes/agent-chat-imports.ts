// Agent Chat transcript import routes for explicit user-owned memory update starts.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  agentChatTranscriptImportRequestSchema,
  type AgentChatTranscriptImportRequest,
  type AgentChatTranscriptImportResult
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { AgentChatTranscriptImportService } from "../agent-chat-transcript-import-service";
import type { WorkspaceService } from "../workspace-service";
import { registerZodRoute } from "../zod-route";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;

// Registers explicit Agent Chat transcript import routes.
export function registerAgentChatImportRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  agentChatTranscriptImportService: AgentChatTranscriptImportService | undefined
): void {
  registerZodRoute<Record<string, never>, AgentChatTranscriptImportRequest, AgentChatTranscriptImportResult, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/chat-transcript-imports",
      operationId: "importAgentChatTranscript",
      summary: "Import a Persona Chat transcript",
      tags: ["chat", "sources", "profile-builds"],
      responseDescription: "Imported chat transcript source and queued profile build",
      paramsSchema: workspaceParamsSchema,
      bodySchema: agentChatTranscriptImportRequestSchema,
      // Imports the chat transcript and marks the response as created.
      handler: async ({ params, body, request, reply }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        await requireWorkspaceOwnedByUser(requireWorkspaceServiceForAccessCheck(workspaceService), params.workspaceId, userId);
        const response = await requireAgentChatTranscriptImportService(agentChatTranscriptImportService).importAgentChatTranscript(
          params.workspaceId,
          body
        );
        reply.status(201);
        return response;
      }
    },
    routes
  );
}

// Resolves the configured chat import service or returns a typed readiness error.
function requireAgentChatTranscriptImportService(
  agentChatTranscriptImportService: AgentChatTranscriptImportService | undefined
): AgentChatTranscriptImportService {
  if (agentChatTranscriptImportService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Agent Chat transcript import service is not configured.");
  }

  return agentChatTranscriptImportService;
}

// Resolves the configured workspace service or returns a typed readiness error.
function requireWorkspaceServiceForAccessCheck(workspaceService: WorkspaceService | undefined): WorkspaceService {
  if (workspaceService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace service is not configured.");
  }

  return workspaceService;
}
