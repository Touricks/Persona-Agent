// Next route proxy for the narrow Persona Chat business-context read.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspacePersonaChatMessageContextRouteContext {
  params: Promise<{
    sessionId: string;
    userMessageId: string;
    workspaceId: string;
  }>;
}

export async function GET(request: Request, context: WorkspacePersonaChatMessageContextRouteContext): Promise<Response> {
  const { sessionId, userMessageId, workspaceId } = await context.params;
  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages/${encodeURIComponent(userMessageId)}/context`,
    request
  );
}
