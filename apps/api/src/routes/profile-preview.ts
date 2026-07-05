// Profile Preview routes for active five-domain PersonaDocument dashboard reads.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  restorePersonaHeadRequestSchema,
  type ProfilePreviewResponse,
  type RestorePersonaHeadRequest,
  type RestorePersonaHeadResult
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { ProfilePreviewService } from "../profile-preview-service";
import type { WorkspaceService } from "../workspace-service";
import { registerZodRoute } from "../zod-route";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

const profilePreviewQuerySchema = z
  .object({
    targetRoleId: z.string().min(1).optional(),
    commitId: z.string().min(1).optional()
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;
type ProfilePreviewQuery = z.infer<typeof profilePreviewQuerySchema>;

// Registers the Profile Preview dashboard read route.
export function registerProfilePreviewRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  profilePreviewService: ProfilePreviewService | undefined
): void {
  registerZodRoute<ProfilePreviewQuery, Record<string, never>, ProfilePreviewResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/profile-preview",
      operationId: "getProfilePreview",
      summary: "Read active PersonaDocument dashboard preview",
      tags: ["profile-preview"],
      responseDescription: "Profile Preview dashboard read model",
      paramsSchema: workspaceParamsSchema,
      querySchema: profilePreviewQuerySchema,
      // Reads the workspace-scoped active or historical PersonaDocument preview.
      handler: async ({ params, query, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireProfilePreviewService(profilePreviewService).getProfilePreview({
          workspaceId: params.workspaceId,
          ...(query.targetRoleId === undefined ? {} : { targetRoleId: query.targetRoleId }),
          ...(query.commitId === undefined ? {} : { commitId: query.commitId })
        });
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, RestorePersonaHeadRequest, RestorePersonaHeadResult, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/profile-preview/restore-head",
      operationId: "restorePersonaHeadFromPreview",
      summary: "Restore active Persona head to an existing version",
      tags: ["profile-preview"],
      responseDescription: "Restored Persona head and head movement audit",
      paramsSchema: workspaceParamsSchema,
      bodySchema: restorePersonaHeadRequestSchema,
      // Moves the active head to an existing commit without creating a PersonaDocument version.
      handler: async ({ params, body, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireProfilePreviewService(profilePreviewService).restorePersonaHead(params.workspaceId, body);
      }
    },
    routes
  );
}

// Resolves the configured Profile Preview service or returns a typed readiness error.
function requireProfilePreviewService(profilePreviewService: ProfilePreviewService | undefined): ProfilePreviewService {
  if (profilePreviewService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Profile Preview service is not configured.");
  }

  return profilePreviewService;
}

// Resolves the configured workspace service or returns a typed readiness error.
function requireWorkspaceServiceForAccessCheck(workspaceService: WorkspaceService | undefined): WorkspaceService {
  if (workspaceService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace service is not configured.");
  }

  return workspaceService;
}

// Resolves the authenticated user and asserts they own the workspace before any Profile Preview handler runs.
async function requireWorkspaceAccess(
  request: Parameters<typeof resolveAuthenticatedUserId>[0],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  workspaceId: string
): Promise<void> {
  const userId = await resolveAuthenticatedUserId(request, authContext);
  await requireWorkspaceOwnedByUser(requireWorkspaceServiceForAccessCheck(workspaceService), workspaceId, userId);
}
