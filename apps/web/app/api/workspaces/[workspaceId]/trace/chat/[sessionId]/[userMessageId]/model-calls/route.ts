// Next route proxy for Product API Persona Chat provider model-call reference reads (087-A / 094 slice 2).
import { proxyPersonaMemoryApiRequest } from "../../../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceChatModelCallsRouteContext {
  params: Promise<{
    sessionId: string;
    userMessageId: string;
    workspaceId: string;
  }>;
}

// Forwards Persona Chat model-call reference list reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceChatModelCallsRouteContext): Promise<Response> {
  const { sessionId, userMessageId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(sessionId)}/${encodeURIComponent(userMessageId)}/model-calls`,
    request
  );
}
