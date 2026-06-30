// Next route proxy for Product API workspace lifecycle routes.
import { proxyPersonaMemoryApiRequest } from "../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards workspace reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceRouteContext): Promise<Response> {
  return proxyWorkspaceRequest(request, context);
}

// Forwards workspace updates to the Fastify Product API.
export async function PATCH(request: Request, context: WorkspaceRouteContext): Promise<Response> {
  return proxyWorkspaceRequest(request, context);
}

// Forwards workspace deletes to the Fastify Product API.
export async function DELETE(request: Request, context: WorkspaceRouteContext): Promise<Response> {
  return proxyWorkspaceRequest(request, context);
}

// Proxies one workspace-scoped request by route-param id.
async function proxyWorkspaceRequest(request: Request, context: WorkspaceRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}`, request);
}
