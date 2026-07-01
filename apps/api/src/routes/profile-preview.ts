// Profile Preview routes for active five-domain PersonaDocument dashboard reads.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ProfilePreviewResponse } from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { ProfilePreviewService } from "../profile-preview-service";
import { registerZodRoute } from "../zod-route";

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
      handler: ({ params, query }) =>
        requireProfilePreviewService(profilePreviewService).getProfilePreview({
          workspaceId: params.workspaceId,
          ...(query.targetRoleId === undefined ? {} : { targetRoleId: query.targetRoleId }),
          ...(query.commitId === undefined ? {} : { commitId: query.commitId })
        })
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
