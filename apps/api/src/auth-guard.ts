// Shared per-request auth resolution and workspace-ownership guard for Product API routes.
import type { FastifyRequest } from "fastify";
import type { WorkspaceService } from "./workspace-service";
import { authSessionCookieName, type AuthService } from "./auth-service";
import { ApiError } from "./errors";

export interface ApiAuthContext {
  authService?: AuthService;
  serviceAccountToken?: string;
  serviceAccountUserId: string;
}

// Resolves the authenticated user id from a session cookie or the eval-harness service bearer token.
export async function resolveAuthenticatedUserId(request: FastifyRequest, authContext: ApiAuthContext): Promise<string> {
  const bearerToken = extractBearerToken(request.headers.authorization);
  if (bearerToken !== undefined && authContext.serviceAccountToken !== undefined && bearerToken === authContext.serviceAccountToken) {
    return authContext.serviceAccountUserId;
  }

  if (authContext.authService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Auth service is not configured.");
  }

  const cookies = (request as FastifyRequest & { cookies?: Record<string, string | undefined> }).cookies ?? {};
  return authContext.authService.requireAuthenticatedUserId(cookies[authSessionCookieName]);
}

// Asserts that the authenticated user owns the workspace, using the same not-found error for missing or foreign workspaces.
export async function requireWorkspaceOwnedByUser(workspaceService: WorkspaceService, workspaceId: string, userId: string): Promise<void> {
  const ownerId = await workspaceService.getWorkspaceOwnerId(workspaceId);
  if (ownerId === undefined || ownerId !== userId) {
    throw new ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  }
}

// Parses a Bearer token from an Authorization header value.
function extractBearerToken(authorizationHeader: string | undefined): string | undefined {
  if (authorizationHeader === undefined) {
    return undefined;
  }

  const match = /^Bearer (.+)$/.exec(authorizationHeader);
  return match?.[1];
}
