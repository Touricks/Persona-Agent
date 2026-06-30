// Workspace and source import routes for the data-backed Product API.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  conversationSourceImportRequestSchema,
  createWorkspaceRequestSchema,
  type ConversationSourceImportRequest,
  type ConversationSourceImportResponse,
  type CreateWorkspaceRequest,
  type CreateWorkspaceResponse
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { SourceImportService } from "../source-import-service";
import { registerZodRoute } from "../zod-route";

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;

// Registers workspace creation and source import routes.
export function registerWorkspaceRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  sourceImportService: SourceImportService | undefined
): void {
  registerZodRoute<Record<string, never>, CreateWorkspaceRequest, CreateWorkspaceResponse>(
    app,
    {
      method: "post",
      url: "/api/workspaces",
      operationId: "createWorkspace",
      summary: "Create a workspace",
      tags: ["workspaces"],
      responseDescription: "Created workspace",
      bodySchema: createWorkspaceRequestSchema,
      // Creates a workspace and marks the HTTP response as created.
      handler: async ({ body, reply }) => {
        const response = await requireSourceImportService(sourceImportService).createWorkspace(body.displayName);
        reply.status(201);
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, ConversationSourceImportRequest, ConversationSourceImportResponse, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/sources",
      operationId: "importWorkspaceSource",
      summary: "Import a conversation source",
      tags: ["workspaces", "sources"],
      responseDescription: "Imported source metadata and quality report",
      paramsSchema: workspaceParamsSchema,
      bodySchema: conversationSourceImportRequestSchema,
      // Imports a workspace source and marks the HTTP response as created.
      handler: async ({ params, body, reply }) => {
        const response = await requireSourceImportService(sourceImportService).importConversationSource(params.workspaceId, body);
        reply.status(201);
        return response;
      }
    },
    routes
  );
}

// Resolves the configured source import service or returns a typed readiness error.
function requireSourceImportService(sourceImportService: SourceImportService | undefined): SourceImportService {
  if (sourceImportService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Source import service is not configured.");
  }

  return sourceImportService;
}
