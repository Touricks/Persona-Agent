// Next route proxy for Product API workspace source imports.
import { proxyPersonaMemoryApiPost, proxyPersonaMemoryApiRequest } from "../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceSourceImportRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards source import requests to the Fastify Product API.
export async function POST(request: Request, context: WorkspaceSourceImportRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiPost(`/api/workspaces/${encodeURIComponent(workspaceId)}/sources`, request);
}

// Forwards source binding summary reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceSourceImportRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/sources`, request);
}
