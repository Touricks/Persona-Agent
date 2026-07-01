// Next route proxy for Product API workspace Trace Console overview reads.
import { proxyPersonaMemoryApiRequest } from "../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceTraceRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards Trace Console overview reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceTraceRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;
  const search = new URL(request.url).search;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/trace${search}`, request);
}
