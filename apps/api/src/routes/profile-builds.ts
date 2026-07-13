// Profile Build routes for queued workflow skeleton starts.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  type ProfileBuildRunListResponse,
  type ProfileBuildRunStatusResponse,
  startProfileBuildRequestSchema,
  type StartProfileBuildRequest,
  type StartProfileBuildResponse
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { ProfileBuildService } from "../profile-build-service";
import type { WorkspaceService } from "../workspace-service";
import { registerZodRoute } from "../zod-route";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;

const profileBuildParamsSchema = workspaceParamsSchema
  .extend({
    profileBuildRunId: z.string().min(1)
  })
  .strict();

const profileBuildListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional()
  })
  .strict();

type ProfileBuildParams = z.infer<typeof profileBuildParamsSchema>;
type ProfileBuildListQuery = z.infer<typeof profileBuildListQuerySchema>;

// Registers profile build workflow routes.
export function registerProfileBuildRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  profileBuildService: ProfileBuildService | undefined
): void {
  registerZodRoute<ProfileBuildListQuery, Record<string, never>, ProfileBuildRunListResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/profile-builds",
      operationId: "listProfileBuildRuns",
      summary: "List workspace Profile Build runs",
      tags: ["profile-builds"],
      responseDescription: "Profile Build business runs",
      paramsSchema: workspaceParamsSchema,
      querySchema: profileBuildListQuerySchema,
      handler: async ({ params, query, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        await requireWorkspaceOwnedByUser(requireWorkspaceServiceForAccessCheck(workspaceService), params.workspaceId, userId);
        return requireProfileBuildService(profileBuildService).listProfileBuildRuns(params.workspaceId, query.limit);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, StartProfileBuildRequest, StartProfileBuildResponse, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/profile-builds",
      operationId: "startProfileBuild",
      summary: "Start a queued profile build",
      tags: ["profile-builds"],
      responseDescription: "Queued profile build run",
      paramsSchema: workspaceParamsSchema,
      bodySchema: startProfileBuildRequestSchema,
      // Starts a queued profile build run and marks the HTTP response as created.
      handler: async ({ params, body, request, reply }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        await requireWorkspaceOwnedByUser(requireWorkspaceServiceForAccessCheck(workspaceService), params.workspaceId, userId);
        const response = await requireProfileBuildService(profileBuildService).startProfileBuild(params.workspaceId, body);
        reply.status(201);
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, ProfileBuildRunStatusResponse, ProfileBuildParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/profile-builds/:profileBuildRunId/status",
      operationId: "getProfileBuildRunStatus",
      summary: "Get Profile Build business status",
      tags: ["profile-builds"],
      responseDescription: "Profile Build business status without Trace payloads",
      paramsSchema: profileBuildParamsSchema,
      handler: async ({ params, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        await requireWorkspaceOwnedByUser(requireWorkspaceServiceForAccessCheck(workspaceService), params.workspaceId, userId);
        return requireProfileBuildService(profileBuildService).getProfileBuildRunStatus(params.workspaceId, params.profileBuildRunId);
      }
    },
    routes
  );
}

// Resolves the configured profile build service or returns a typed readiness error.
function requireProfileBuildService(profileBuildService: ProfileBuildService | undefined): ProfileBuildService {
  if (profileBuildService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Profile build service is not configured.");
  }

  return profileBuildService;
}

// Resolves the configured workspace service or returns a typed readiness error.
function requireWorkspaceServiceForAccessCheck(workspaceService: WorkspaceService | undefined): WorkspaceService {
  if (workspaceService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace service is not configured.");
  }

  return workspaceService;
}
