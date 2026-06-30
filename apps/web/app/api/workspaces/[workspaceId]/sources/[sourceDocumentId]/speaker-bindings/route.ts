// Next route proxy for Product API source speaker binding confirmation.
import { proxyPersonaMemoryApiPost } from "../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface SourceSpeakerBindingsRouteContext {
  params: Promise<{
    workspaceId: string;
    sourceDocumentId: string;
  }>;
}

// Forwards source speaker binding confirmation to the Fastify Product API.
export async function POST(request: Request, context: SourceSpeakerBindingsRouteContext): Promise<Response> {
  const { workspaceId, sourceDocumentId } = await context.params;

  return proxyPersonaMemoryApiPost(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(sourceDocumentId)}/speaker-bindings`,
    request
  );
}
