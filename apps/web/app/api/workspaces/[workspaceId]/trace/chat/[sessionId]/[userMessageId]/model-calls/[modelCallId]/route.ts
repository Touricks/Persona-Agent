// Next route proxy for Product API Persona Chat provider model-call payload reads (087-A W4).
import { proxyPersonaMemoryApiRequest } from "../../../../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceChatModelCallPayloadRouteContext {
  params: Promise<{
    modelCallId: string;
    sessionId: string;
    userMessageId: string;
    workspaceId: string;
  }>;
}

// Forwards Persona Chat provider model-call payload reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceChatModelCallPayloadRouteContext): Promise<Response> {
  const { modelCallId, sessionId, userMessageId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(sessionId)}/${encodeURIComponent(userMessageId)}/model-calls/${encodeURIComponent(modelCallId)}`,
    request
  );
}
