// Profile Build routes for queued workflow skeleton starts.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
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

// Registers profile build workflow routes.
export function registerProfileBuildRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  profileBuildService: ProfileBuildService | undefined
): void {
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
