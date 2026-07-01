// Next route proxy for Product API workspace Profile Preview reads.
import { proxyPersonaMemoryApiRequest } from "../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceProfilePreviewRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards Profile Preview reads to the Fastify Product API with query parameters preserved.
export async function GET(request: Request, context: WorkspaceProfilePreviewRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;
  const search = new URL(request.url).search;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/profile-preview${search}`, request);
}
