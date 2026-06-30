// Next route proxy for Product API single workspace role updates.
import { proxyPersonaMemoryApiRequest } from "../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceRoleRouteContext {
  params: Promise<{
    workspaceId: string;
    roleId: string;
  }>;
}

// Forwards workspace role display-field updates to the Fastify Product API.
export async function PATCH(request: Request, context: WorkspaceRoleRouteContext): Promise<Response> {
  const { workspaceId, roleId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/roles/${encodeURIComponent(roleId)}`,
    request
  );
}
