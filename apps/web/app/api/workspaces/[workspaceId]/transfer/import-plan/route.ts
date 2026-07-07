// Next route proxy for Product API person transfer import analysis (ADR-020, read-only phase 1).
import { proxyPersonaMemoryApiPost } from "../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface TransferImportPlanRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards person transfer import-plan analysis to the Fastify Product API.
export async function POST(request: Request, context: TransferImportPlanRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiPost(`/api/workspaces/${encodeURIComponent(workspaceId)}/transfer/import-plan`, request);
}
