// Canonical workspace-wide model-call Trace routes. They are GET-only and enforce workspace ownership
// before returning either metadata or the server-redacted effective input/output snapshot record.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { WorkspaceModelCallDetailResponse, WorkspaceModelCallListResponse } from "@persona-memory/contracts";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { WorkspaceModelCallTraceService } from "../workspace-model-call-trace-service";
import type { WorkspaceService } from "../workspace-service";
import { registerZodRoute } from "../zod-route";

const workspaceParamsSchema = z.object({ workspaceId: z.string().min(1) }).strict();
const modelCallParamsSchema = workspaceParamsSchema.extend({ modelCallId: z.string().min(1) }).strict();
const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).optional(),
  status: z.enum(["succeeded", "failed"]).optional(),
  modelRef: z.string().min(1).max(512).optional(),
  providerSurfaceId: z.string().min(1).max(512).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional()
}).strict().superRefine((query, context) => {
  if (query.from !== undefined && query.to !== undefined && new Date(query.from).getTime() > new Date(query.to).getTime()) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["from"], message: "from must be earlier than or equal to to" });
  }
});

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;
type ModelCallParams = z.infer<typeof modelCallParamsSchema>;
type ListQuery = z.infer<typeof listQuerySchema>;

export function registerWorkspaceModelCallTraceRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  traceService: WorkspaceModelCallTraceService | undefined
): void {
  registerZodRoute<ListQuery, Record<string, never>, WorkspaceModelCallListResponse, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/trace/model-calls",
      operationId: "listWorkspaceModelCalls",
      summary: "List workspace model-call Trace metadata",
      tags: ["trace"],
      responseDescription: "Workspace model-call metadata and canonical snapshot availability",
      paramsSchema: workspaceParamsSchema,
      querySchema: listQuerySchema,
      handler: async ({ params, query, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireTraceService(traceService).listWorkspaceModelCalls({
          workspaceId: params.workspaceId,
          ...(query.limit === undefined ? {} : { limit: query.limit }),
          ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
          ...(query.status === undefined ? {} : { status: query.status }),
          ...(query.modelRef === undefined ? {} : { modelRef: query.modelRef }),
          ...(query.providerSurfaceId === undefined ? {} : { providerSurfaceId: query.providerSurfaceId }),
          ...(query.from === undefined ? {} : { from: new Date(query.from) }),
          ...(query.to === undefined ? {} : { to: new Date(query.to) })
        });
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, WorkspaceModelCallDetailResponse, ModelCallParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/trace/model-calls/:modelCallId",
      operationId: "getWorkspaceModelCall",
      summary: "Read one workspace model-call Trace record",
      tags: ["trace"],
      responseDescription: "Metadata plus a server-redacted canonical model-call record when available",
      paramsSchema: modelCallParamsSchema,
      handler: async ({ params, request }) => {
        await requireWorkspaceAccess(request, authContext, workspaceService, params.workspaceId);
        return requireTraceService(traceService).getWorkspaceModelCall(params.workspaceId, params.modelCallId);
      }
    },
    routes
  );
}

function requireTraceService(service: WorkspaceModelCallTraceService | undefined): WorkspaceModelCallTraceService {
  if (service === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace model-call Trace service is not configured.");
  }
  return service;
}

function requireWorkspaceService(service: WorkspaceService | undefined): WorkspaceService {
  if (service === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Workspace service is not configured.");
  }
  return service;
}

async function requireWorkspaceAccess(
  request: Parameters<typeof resolveAuthenticatedUserId>[0],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  workspaceId: string
): Promise<void> {
  const userId = await resolveAuthenticatedUserId(request, authContext);
  await requireWorkspaceOwnedByUser(requireWorkspaceService(workspaceService), workspaceId, userId);
}
