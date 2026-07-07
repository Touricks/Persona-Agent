// Next route proxy for Product API persona transfer exports (ADR-020).
import { proxyPersonaMemoryApiRequest } from "../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface TransferExportRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards transfer package exports (workspace kind or person kind via ?roleId=) to the Fastify Product API.
export async function GET(request: Request, context: TransferExportRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;
  const search = new URL(request.url).search;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/transfer/export${search}`, request);
}
