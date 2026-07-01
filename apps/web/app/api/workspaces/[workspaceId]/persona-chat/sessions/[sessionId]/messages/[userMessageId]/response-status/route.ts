// Next route proxy for Product API Persona Chat response status reads.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspacePersonaChatResponseStatusRouteContext {
  params: Promise<{
    sessionId: string;
    userMessageId: string;
    workspaceId: string;
  }>;
}

// Forwards Persona Chat response status reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspacePersonaChatResponseStatusRouteContext): Promise<Response> {
  const { sessionId, userMessageId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages/${encodeURIComponent(userMessageId)}/response-status`,
    request
  );
}
