// Next route proxy for Product API source speaker reads.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface SourceSpeakersRouteContext {
  params: Promise<{
    workspaceId: string;
    sourceDocumentId: string;
  }>;
}

// Forwards source speaker reads to the Fastify Product API.
export async function GET(request: Request, context: SourceSpeakersRouteContext): Promise<Response> {
  const { workspaceId, sourceDocumentId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(sourceDocumentId)}/speakers`,
    request
  );
}
