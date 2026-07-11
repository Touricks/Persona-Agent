// Next route proxy for one Persona Chat provider model-call payload blob (087-A / 094 slice 2).
import { proxyPersonaMemoryApiRequest } from "../../../../../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceChatModelCallPayloadRouteContext {
  params: Promise<{
    modelCallId: string;
    sessionId: string;
    userMessageId: string;
    workspaceId: string;
  }>;
}

// Forwards one Persona Chat model-call payload read to the Fastify Product API.
export async function GET(request: Request, context: WorkspaceChatModelCallPayloadRouteContext): Promise<Response> {
  const { modelCallId, sessionId, userMessageId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(sessionId)}/${encodeURIComponent(userMessageId)}/model-calls/${encodeURIComponent(modelCallId)}/payload`,
    request
  );
}
