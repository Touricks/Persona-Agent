// Workspace and source import routes for the data-backed Product API.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  bulkDeleteWorkspacesRequestSchema,
  conversationSourceImportRequestSchema,
  createWorkspaceRequestSchema,
  updateWorkspaceRequestSchema,
  type BulkDeleteWorkspacesRequest,
  type BulkDeleteWorkspacesResponse,
  type ConversationSourceImportRequest,
  type ConversationSourceImportResponse,
  type CreateWorkspaceRequest,
  type CreateWorkspaceResponse,
  type DeleteWorkspaceResponse,
  type ListWorkspacesResponse,
  type UpdateWorkspaceRequest,
  type WorkspaceHomeSummaryResponse,
  type WorkspaceResponse
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { SourceImportService } from "../source-import-service";
import type { WorkspaceService } from "../workspace-service";
import { registerZodRoute } from "../zod-route";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";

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
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  sourceImportService: SourceImportService | undefined
): void {
  registerZodRoute<Record<string, never>, Record<string, never>, ListWorkspacesResponse>(
    app,
    {
      method: "get",
      url: "/api/workspaces",
      operationId: "listWorkspaces",
      summary: "List workspaces",
      tags: ["workspaces"],
      responseDescription: "Workspace catalog",
      // Lists durable workspace catalog rows owned by the authenticated user.
      handler: async ({ request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        return requireWorkspaceService(workspaceService).listWorkspaces(userId);
      }
    },
    routes
  );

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
      // Creates a workspace owned by the authenticated user and marks the HTTP response as created.
      handler: async ({ body, request, reply }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        const response = await requireWorkspaceService(workspaceService).createWorkspace(body, userId);
        reply.status(201);
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, BulkDeleteWorkspacesRequest, BulkDeleteWorkspacesResponse>(
    app,
    {
      method: "post",
      url: "/api/workspaces/bulk-delete",
      operationId: "bulkDeleteWorkspaces",
      summary: "Bulk delete workspaces",
      tags: ["workspaces"],
      responseDescription: "Deleted workspaces",
      bodySchema: bulkDeleteWorkspacesRequestSchema,
      // Deletes selected workspaces owned by the authenticated user through the WorkspaceService all-or-nothing boundary.
      handler: async ({ body, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        const service = requireWorkspaceService(workspaceService);
        await service.assertAllOwnedBy(body.workspaceIds, userId);
        return service.deleteWorkspaces(body.workspaceIds);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, WorkspaceResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId",
      operationId: "getWorkspace",
      summary: "Get a workspace",
      tags: ["workspaces"],
      responseDescription: "Workspace",
      paramsSchema: workspaceParamsSchema,
      // Reads one durable workspace catalog row owned by the authenticated user.
      handler: async ({ params, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        const service = requireWorkspaceService(workspaceService);
        await requireWorkspaceOwnedByUser(service, params.workspaceId, userId);
        return service.getWorkspace(params.workspaceId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, WorkspaceHomeSummaryResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/home-summary",
      operationId: "getWorkspaceHomeSummary",
      summary: "Get workspace home summary",
      tags: ["workspaces"],
      responseDescription: "Workspace Home module state",
      paramsSchema: workspaceParamsSchema,
      // Reads the workspace home dashboard state from repository-backed product tables.
      handler: async ({ params, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        const service = requireWorkspaceService(workspaceService);
        await requireWorkspaceOwnedByUser(service, params.workspaceId, userId);
        return service.getWorkspaceHomeSummary(params.workspaceId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, UpdateWorkspaceRequest, WorkspaceResponse, WorkspaceParams>(
    app,
    {
      method: "patch",
      url: "/api/workspaces/:workspaceId",
      operationId: "updateWorkspace",
      summary: "Update a workspace",
      tags: ["workspaces"],
      responseDescription: "Updated workspace",
      paramsSchema: workspaceParamsSchema,
      bodySchema: updateWorkspaceRequestSchema,
      // Updates user-owned workspace catalog fields.
      handler: async ({ params, body, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        const service = requireWorkspaceService(workspaceService);
        await requireWorkspaceOwnedByUser(service, params.workspaceId, userId);
        return service.updateWorkspace(params.workspaceId, body);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, DeleteWorkspaceResponse, WorkspaceParams>(
    app,
    {
      method: "delete",
      url: "/api/workspaces/:workspaceId",
      operationId: "deleteWorkspace",
      summary: "Delete a workspace",
      tags: ["workspaces"],
      responseDescription: "Deleted workspace",
      paramsSchema: workspaceParamsSchema,
      // Deletes the workspace and workspace-scoped product rows.
      handler: async ({ params, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        const service = requireWorkspaceService(workspaceService);
        await requireWorkspaceOwnedByUser(service, params.workspaceId, userId);
        return service.deleteWorkspace(params.workspaceId);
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
      handler: async ({ params, body, request, reply }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        await requireWorkspaceOwnedByUser(requireWorkspaceService(workspaceService), params.workspaceId, userId);
        const response = await requireSourceImportService(sourceImportService).importConversationSource(params.workspaceId, body);
        reply.status(201);
        return response;
      }
    },
    routes
  );
}

// Resolves the configured workspace service or returns a typed readiness error.
function requireWorkspaceService(workspaceService: WorkspaceService | undefined): WorkspaceService {
  if (workspaceService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace service is not configured.");
  }

  return workspaceService;
}

// Resolves the configured source import service or returns a typed readiness error.
function requireSourceImportService(sourceImportService: SourceImportService | undefined): SourceImportService {
  if (sourceImportService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Source import service is not configured.");
  }

  return sourceImportService;
}
