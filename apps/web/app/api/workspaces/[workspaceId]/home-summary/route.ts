// Next route proxy for Product API Workspace Home summary reads.
import { proxyPersonaMemoryApiRequest } from "../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceHomeSummaryRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards Workspace Home summary reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceHomeSummaryRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/home-summary`, request);
}
