// Next route proxy for Product API per-speaker binding draft saves.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface BindingDraftRouteContext {
  params: Promise<{
    workspaceId: string;
    sourceDocumentId: string;
    sourceSpeakerId: string;
  }>;
}

// Forwards one speaker's binding draft upsert to the Fastify Product API.
export async function PUT(request: Request, context: BindingDraftRouteContext): Promise<Response> {
  const { workspaceId, sourceDocumentId, sourceSpeakerId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(sourceDocumentId)}/speakers/${encodeURIComponent(sourceSpeakerId)}/binding-draft`,
    request
  );
}
