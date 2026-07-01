// Next route proxy for Product API Persona Chat session trace reads.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceChatSessionTraceRouteContext {
  params: Promise<{
    sessionId: string;
    workspaceId: string;
  }>;
}

// Forwards Persona Chat session trace detail reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceChatSessionTraceRouteContext): Promise<Response> {
  const { sessionId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(sessionId)}`,
    request
  );
}
