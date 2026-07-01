// Next route proxy for Product API explicit Persona Chat transcript imports.
import { proxyPersonaMemoryApiPost } from "../../../../../src/import/import-api-proxy";

interface ChatTranscriptImportRouteContext {
  params: Promise<{ workspaceId: string }>;
}

// Forwards explicit chat transcript import requests to the Fastify Product API.
export async function POST(request: Request, context: ChatTranscriptImportRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiPost(`/api/workspaces/${encodeURIComponent(workspaceId)}/chat-transcript-imports`, request);
}
