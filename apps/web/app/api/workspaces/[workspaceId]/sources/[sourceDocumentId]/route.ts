// Next route proxy for Product API source metadata operations.
import { proxyPersonaMemoryApiRequest } from "../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface SourceDocumentRouteContext {
  params: Promise<{
    workspaceId: string;
    sourceDocumentId: string;
  }>;
}

// Forwards pending source deletion requests to the Fastify Product API.
export async function DELETE(request: Request, context: SourceDocumentRouteContext): Promise<Response> {
  const { workspaceId, sourceDocumentId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(sourceDocumentId)}`,
    request
  );
}
