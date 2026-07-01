// Next route proxy for Product API Persona Chat message trace reads.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceChatMessageTraceRouteContext {
  params: Promise<{
    sessionId: string;
    userMessageId: string;
    workspaceId: string;
  }>;
}

// Forwards Persona Chat message trace detail reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceChatMessageTraceRouteContext): Promise<Response> {
  const { sessionId, userMessageId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(sessionId)}/${encodeURIComponent(userMessageId)}`,
    request
  );
}
