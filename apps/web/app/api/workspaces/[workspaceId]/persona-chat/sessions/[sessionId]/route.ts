// Next route proxy for Product API Persona Chat session detail reads.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspacePersonaChatSessionDetailRouteContext {
  params: Promise<{
    sessionId: string;
    workspaceId: string;
  }>;
}

// Forwards Persona Chat session detail reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspacePersonaChatSessionDetailRouteContext): Promise<Response> {
  const { sessionId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions/${encodeURIComponent(sessionId)}`,
    request
  );
}
