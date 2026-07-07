// Next route proxy for Product API person transfer import execution (ADR-020, phase 2).
import { proxyPersonaMemoryApiPost } from "../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface TransferImportRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards person transfer import execution to the Fastify Product API.
export async function POST(request: Request, context: TransferImportRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiPost(`/api/workspaces/${encodeURIComponent(workspaceId)}/transfer/import`, request);
}
