// Role registry and source speaker binding routes for the Product API.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  confirmSpeakerBindingRequestSchema,
  createWorkspaceRoleRequestSchema,
  updateWorkspaceRoleRequestSchema,
  type ConfirmSpeakerBindingRequest,
  type ConfirmSpeakerBindingResponse,
  type CreateWorkspaceRoleRequest,
  type SourceBindingSummaryListResponse,
  type SourceSpeakerListResponse,
  type UpdateWorkspaceRoleRequest,
  type WorkspaceRoleListResponse,
  type WorkspaceRoleResponse
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { RoleBindingService } from "../role-binding-service";
import { registerZodRoute } from "../zod-route";

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

const roleParamsSchema = z
  .object({
    workspaceId: z.string().min(1),
    roleId: z.string().min(1)
  })
  .strict();

const sourceParamsSchema = z
  .object({
    workspaceId: z.string().min(1),
    sourceDocumentId: z.string().min(1)
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;
type RoleParams = z.infer<typeof roleParamsSchema>;
type SourceParams = z.infer<typeof sourceParamsSchema>;

// Registers role registry and source speaker binding routes.
export function registerRoleRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  roleBindingService: RoleBindingService | undefined
): void {
  registerZodRoute<Record<string, never>, CreateWorkspaceRoleRequest, WorkspaceRoleResponse, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/roles",
      operationId: "createWorkspaceRole",
      summary: "Create a workspace role",
      tags: ["roles"],
      responseDescription: "Created workspace role",
      paramsSchema: workspaceParamsSchema,
      bodySchema: createWorkspaceRoleRequestSchema,
      // Creates a workspace role and marks the HTTP response as created.
      handler: async ({ params, body, reply }) => {
        const response = await requireRoleBindingService(roleBindingService).createWorkspaceRole(params.workspaceId, body);
        reply.status(201);
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, WorkspaceRoleListResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/roles",
      operationId: "listWorkspaceRoles",
      summary: "List workspace roles",
      tags: ["roles"],
      responseDescription: "Workspace roles",
      paramsSchema: workspaceParamsSchema,
      // Lists workspace roles for the registry.
      handler: ({ params }) => requireRoleBindingService(roleBindingService).listWorkspaceRoles(params.workspaceId)
    },
    routes
  );

  registerZodRoute<Record<string, never>, UpdateWorkspaceRoleRequest, WorkspaceRoleResponse, RoleParams>(
    app,
    {
      method: "patch",
      url: "/api/workspaces/:workspaceId/roles/:roleId",
      operationId: "updateWorkspaceRole",
      summary: "Update a workspace role",
      tags: ["roles"],
      responseDescription: "Updated workspace role",
      paramsSchema: roleParamsSchema,
      bodySchema: updateWorkspaceRoleRequestSchema,
      // Updates user-owned role fields and role profile class.
      handler: ({ params, body }) =>
        requireRoleBindingService(roleBindingService).updateWorkspaceRole(params.workspaceId, params.roleId, body)
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, SourceBindingSummaryListResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/sources",
      operationId: "listWorkspaceSourceBindingSummaries",
      summary: "List source binding summaries",
      tags: ["roles", "sources"],
      responseDescription: "Imported sources with speaker binding progress",
      paramsSchema: workspaceParamsSchema,
      // Lists imported sources with binding progress for the Role Registry.
      handler: ({ params }) => requireRoleBindingService(roleBindingService).listSourceBindingSummaries(params.workspaceId)
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, SourceSpeakerListResponse, SourceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers",
      operationId: "listSourceSpeakers",
      summary: "List source speakers and bindings",
      tags: ["roles", "sources"],
      responseDescription: "Source speakers and bindings",
      paramsSchema: sourceParamsSchema,
      // Lists source speakers and current binding rows.
      handler: ({ params }) =>
        requireRoleBindingService(roleBindingService).listSourceSpeakers(params.workspaceId, params.sourceDocumentId)
    },
    routes
  );

  registerZodRoute<Record<string, never>, ConfirmSpeakerBindingRequest, ConfirmSpeakerBindingResponse, SourceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings",
      operationId: "confirmSourceSpeakerBinding",
      summary: "Confirm a source speaker binding",
      tags: ["roles", "sources"],
      responseDescription: "Confirmed speaker binding",
      paramsSchema: sourceParamsSchema,
      bodySchema: confirmSpeakerBindingRequestSchema,
      // Confirms a source speaker binding and marks the HTTP response as created.
      handler: async ({ params, body, reply }) => {
        const response = await requireRoleBindingService(roleBindingService).confirmSpeakerBinding(
          params.workspaceId,
          params.sourceDocumentId,
          body
        );
        reply.status(201);
        return response;
      }
    },
    routes
  );
}

// Resolves the configured role binding service or returns a typed readiness error.
function requireRoleBindingService(roleBindingService: RoleBindingService | undefined): RoleBindingService {
  if (roleBindingService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Role binding service is not configured.");
  }

  return roleBindingService;
}
