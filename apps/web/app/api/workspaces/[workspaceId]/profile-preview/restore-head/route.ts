// Next route proxy for Product API Persona head restore requests from Profile Preview.
import { proxyPersonaMemoryApiPost } from "../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceProfilePreviewRestoreRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards Persona head restore requests to the Fastify Product API.
export async function POST(request: Request, context: WorkspaceProfilePreviewRestoreRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiPost(`/api/workspaces/${encodeURIComponent(workspaceId)}/profile-preview/restore-head`, request);
}
