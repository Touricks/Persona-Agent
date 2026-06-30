// Next route proxy for Product API workspace role registry routes.
import { proxyPersonaMemoryApiPost, proxyPersonaMemoryApiRequest } from "../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceRolesRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards workspace role reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceRolesRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/roles`, request);
}

// Forwards workspace role creation requests to the Fastify Product API.
export async function POST(request: Request, context: WorkspaceRolesRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiPost(`/api/workspaces/${encodeURIComponent(workspaceId)}/roles`, request);
}
