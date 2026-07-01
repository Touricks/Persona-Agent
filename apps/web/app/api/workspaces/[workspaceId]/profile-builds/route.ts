// Next route proxy for Product API workspace Profile Build start route.
import { proxyPersonaMemoryApiPost } from "../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceProfileBuildsRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards Profile Build start requests to the Fastify Product API.
export async function POST(request: Request, context: WorkspaceProfileBuildsRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiPost(`/api/workspaces/${encodeURIComponent(workspaceId)}/profile-builds`, request);
}
