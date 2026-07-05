// Role registry and source speaker binding routes for the Product API.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  confirmSpeakerBindingRequestSchema,
  createWorkspaceRoleRequestSchema,
  maxWorkspaceRoleNoteLength,
  saveSpeakerBindingDraftRequestSchema,
  updateWorkspaceRoleRequestSchema,
  type ConfirmSpeakerBindingRequest,
  type ConfirmSpeakerBindingResponse,
  type CreateWorkspaceRoleRequest,
  type SaveSpeakerBindingDraftRequest,
  type SaveSpeakerBindingDraftResponse,
  type SourceBindingSummaryListResponse,
  type SourceSpeakerListResponse,
  type UpdateWorkspaceRoleRequest,
  type WorkspaceRoleListResponse,
  type WorkspaceRoleResponse
} from "@persona-memory/contracts";
import { ApiError, apiErrorFromZodError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { DeleteSourceResponse, RoleBindingService } from "../role-binding-service";
import type { WorkspaceService } from "../workspace-service";
import { registerZodRoute } from "../zod-route";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";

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

const sourceSpeakerParamsSchema = z
  .object({
    workspaceId: z.string().min(1),
    sourceDocumentId: z.string().min(1),
    sourceSpeakerId: z.string().min(1)
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;
type RoleParams = z.infer<typeof roleParamsSchema>;
type SourceParams = z.infer<typeof sourceParamsSchema>;
type SourceSpeakerParams = z.infer<typeof sourceSpeakerParamsSchema>;

// Registers role registry and source speaker binding routes.
export function registerRoleRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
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
      validationErrorMapper: mapRoleValidationError,
      // Creates a workspace role and marks the HTTP response as created.
      handler: async ({ params, body, request, reply }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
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
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireRoleBindingService(roleBindingService).listWorkspaceRoles(params.workspaceId);
      }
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
      validationErrorMapper: mapRoleValidationError,
      // Updates user-owned role display fields.
      handler: async ({ params, body, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireRoleBindingService(roleBindingService).updateWorkspaceRole(params.workspaceId, params.roleId, body);
      }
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
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireRoleBindingService(roleBindingService).listSourceBindingSummaries(params.workspaceId);
      }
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
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireRoleBindingService(roleBindingService).listSourceSpeakers(params.workspaceId, params.sourceDocumentId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, SaveSpeakerBindingDraftRequest, SaveSpeakerBindingDraftResponse, SourceSpeakerParams>(
    app,
    {
      method: "put",
      url: "/api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers/:sourceSpeakerId/binding-draft",
      operationId: "saveSpeakerBindingDraft",
      summary: "Save one speaker's binding draft",
      tags: ["roles", "sources"],
      responseDescription: "Saved speaker binding draft",
      paramsSchema: sourceSpeakerParamsSchema,
      bodySchema: saveSpeakerBindingDraftRequestSchema,
      validationErrorMapper: mapSpeakerBindingValidationError,
      // Upserts one speaker's saved draft; drafts never create roles or effective bindings.
      handler: async ({ params, body, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireRoleBindingService(roleBindingService).saveSpeakerBindingDraft(
          params.workspaceId,
          params.sourceDocumentId,
          params.sourceSpeakerId,
          body
        );
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, ConfirmSpeakerBindingRequest, ConfirmSpeakerBindingResponse, SourceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings",
      operationId: "confirmSourceSpeakerBinding",
      summary: "Commit saved speaker binding drafts",
      tags: ["roles", "sources"],
      responseDescription: "Confirmed speaker bindings",
      paramsSchema: sourceParamsSchema,
      bodySchema: confirmSpeakerBindingRequestSchema,
      validationErrorMapper: mapSpeakerBindingValidationError,
      // Commits every saved draft for the source and marks the HTTP response as created.
      handler: async ({ params, request, reply }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        const response = await requireRoleBindingService(roleBindingService).confirmSpeakerBinding(
          params.workspaceId,
          params.sourceDocumentId
        );
        reply.status(201);
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, DeleteSourceResponse, SourceParams>(
    app,
    {
      method: "delete",
      url: "/api/workspaces/:workspaceId/sources/:sourceDocumentId",
      operationId: "deletePendingSource",
      summary: "Delete a pending unbound source",
      tags: ["roles", "sources"],
      responseDescription: "Deleted pending source",
      paramsSchema: sourceParamsSchema,
      // Deletes only pending unbound sources while preserving processed source history.
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireRoleBindingService(roleBindingService).deletePendingSource(params.workspaceId, params.sourceDocumentId);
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

// Resolves the configured workspace service or returns a typed readiness error.
function requireWorkspaceServiceForAccessCheck(workspaceService: WorkspaceService | undefined): WorkspaceService {
  if (workspaceService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace service is not configured.");
  }

  return workspaceService;
}

// Resolves the authenticated user and asserts they own the workspace before any role/source handler runs.
async function requireWorkspaceAccess(
  request: Parameters<typeof resolveAuthenticatedUserId>[0],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  workspaceId: string
): Promise<void> {
  const userId = await resolveAuthenticatedUserId(request, authContext);
  await requireWorkspaceOwnedByUser(requireWorkspaceServiceForAccessCheck(workspaceService), workspaceId, userId);
}

// Maps role DTO validation failures that have product-level error codes.
function mapRoleValidationError(error: z.ZodError): ApiError {
  if (hasIssuePathSegment(error, "note")) {
    return mappedValidationError(error, "ROLE_NOTE_TOO_LONG", `Role note must be at most ${maxWorkspaceRoleNoteLength} characters.`);
  }

  return apiErrorFromZodError(error);
}

// Maps speaker-binding DTO validation failures that have product-level error codes.
function mapSpeakerBindingValidationError(error: z.ZodError): ApiError {
  if (hasIssuePathSegment(error, "note")) {
    return mappedValidationError(error, "ROLE_NOTE_TOO_LONG", `Role note must be at most ${maxWorkspaceRoleNoteLength} characters.`);
  }
  if (hasIssuePathSegment(error, "displayName")) {
    return mappedValidationError(error, "BINDING_DISPLAY_NAME_REQUIRED", "create_new decisions require displayName.");
  }
  if (hasIssuePathSegment(error, "roleId")) {
    return mappedValidationError(error, "BINDING_EXISTING_ROLE_REQUIRED", "bind_existing decisions require roleId.");
  }
  if (hasIssuePathSegment(error, "originSourceSpeakerId")) {
    return mappedValidationError(error, "DRAFT_ORIGIN_INVALID", "bind_draft_person drafts require originSourceSpeakerId.");
  }
  if (hasIssuePathSegment(error, "decision") || hasIssuePathSegment(error, "decisions")) {
    return mappedValidationError(error, "BINDING_DECISION_INVALID", "Speaker binding request must use the supported decisions.");
  }

  return apiErrorFromZodError(error);
}

// Checks whether any Zod issue path contains a named field segment.
function hasIssuePathSegment(error: z.ZodError, pathSegment: string): boolean {
  return error.issues.some((issue) => issue.path.some((segment) => segment === pathSegment));
}

// Wraps a validation failure in a route-specific API code while preserving field issues.
function mappedValidationError(error: z.ZodError, code: string, message: string): ApiError {
  return new ApiError(400, code, message, apiErrorFromZodError(error).issues);
}
