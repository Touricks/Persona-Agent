// Transfer (persona memory export/import) routes for the data-backed Product API (ADR-020).
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  transferImportPlanRequestSchema,
  transferImportReplanErrorCode,
  transferPersonImportRequestSchema,
  workspaceTransferImportRequestSchema,
  type PersonaTransferPackage,
  type TransferImportPlanRequest,
  type TransferImportPlanResponse,
  type TransferPersonImportRequest,
  type TransferPersonImportResponse,
  type WorkspaceTransferImportRequest,
  type WorkspaceTransferImportResponse
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import { registerZodRoute } from "../zod-route";
import { resolveAuthenticatedUserId, requireWorkspaceOwnedByUser, type ApiAuthContext } from "../auth-guard";
import { TransferImportReplanError, type TransferService } from "../transfer-service";
import type { WorkspaceService } from "../workspace-service";

// Route-level payload cap for both import routes (ADR-020 Q2); the frontend pre-checks the same value.
export const transferImportBodyLimitBytes = 20 * 1024 * 1024;

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;

const exportQuerySchema = z
  .object({
    roleId: z.string().min(1).optional()
  })
  .strict();

type ExportQuery = z.infer<typeof exportQuerySchema>;

// Registers the four transfer routes: export, workspace import, person import-plan, person import.
export function registerTransferRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  authContext: ApiAuthContext,
  workspaceService: WorkspaceService | undefined,
  transferService: TransferService | undefined
): void {
  registerZodRoute<ExportQuery, Record<string, never>, PersonaTransferPackage, WorkspaceParams>(
    app,
    {
      method: "get",
      url: "/api/workspaces/:workspaceId/transfer/export",
      operationId: "exportTransferPackage",
      summary: "Export a workspace or person transfer package",
      tags: ["transfer"],
      responseDescription: "Pure JSON persona transfer package (file naming happens client-side)",
      paramsSchema: workspaceParamsSchema,
      querySchema: exportQuerySchema,
      // Synchronous head-snapshot export; kind=workspace without roleId, kind=person with roleId.
      handler: async ({ params, query, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        await requireWorkspaceOwnedByUser(requireWorkspaceService(workspaceService), params.workspaceId, userId);
        return requireTransferService(transferService).exportPackage(params.workspaceId, query.roleId);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, WorkspaceTransferImportRequest, WorkspaceTransferImportResponse>(
    app,
    {
      method: "post",
      url: "/api/workspaces/import",
      operationId: "importWorkspaceFromTransferFile",
      summary: "Import a workspace transfer package as a new workspace",
      tags: ["transfer", "workspaces"],
      responseDescription: "Restored workspace with its role registry and memory_import commits",
      bodySchema: workspaceTransferImportRequestSchema,
      bodyLimit: transferImportBodyLimitBytes,
      // User-guard only (same construction as POST /api/workspaces): the workspace does not exist yet.
      handler: async ({ body, request, reply }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        const response = await requireTransferService(transferService).importWorkspace(userId, body);
        reply.status(201);
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, TransferImportPlanRequest, TransferImportPlanResponse, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/transfer/import-plan",
      operationId: "planTransferPersonImport",
      summary: "Analyze a person transfer package against this workspace (read-only)",
      tags: ["transfer"],
      responseDescription: "Conflict/provenance plan; zero writes",
      paramsSchema: workspaceParamsSchema,
      bodySchema: transferImportPlanRequestSchema,
      bodyLimit: transferImportBodyLimitBytes,
      handler: async ({ params, body, request }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        await requireWorkspaceOwnedByUser(requireWorkspaceService(workspaceService), params.workspaceId, userId);
        return requireTransferService(transferService).planPersonImport(params.workspaceId, body.fileContent);
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, TransferPersonImportRequest, TransferPersonImportResponse, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/transfer/import",
      operationId: "executeTransferPersonImport",
      summary: "Execute a person transfer import with explicit landing decisions",
      tags: ["transfer"],
      responseDescription: "Imported person, counterpart landing outcomes, and embedding indexing state",
      paramsSchema: workspaceParamsSchema,
      bodySchema: transferPersonImportRequestSchema,
      bodyLimit: transferImportBodyLimitBytes,
      // Full re-verification and in-transaction re-analysis; a stale decision set answers 409 with
      // the freshest plan attached beside the standard error envelope (frontend re-renders step 2).
      handler: async ({ params, body, request, reply }) => {
        const userId = await resolveAuthenticatedUserId(request, authContext);
        await requireWorkspaceOwnedByUser(requireWorkspaceService(workspaceService), params.workspaceId, userId);
        try {
          const response = await requireTransferService(transferService).executePersonImport(params.workspaceId, body);
          reply.status(201);
          return response;
        } catch (error) {
          if (error instanceof TransferImportReplanError) {
            await reply.status(409).send({
              error: {
                code: transferImportReplanErrorCode,
                message: error.message,
                requestId: String(request.headers["x-request-id"] ?? request.id)
              },
              plan: error.plan
            });
            return reply;
          }
          throw error;
        }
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

// Resolves the configured transfer service or returns a typed readiness error.
function requireTransferService(transferService: TransferService | undefined): TransferService {
  if (transferService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Transfer service is not configured.");
  }

  return transferService;
}
