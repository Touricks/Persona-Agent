// Next route proxy for Product API Persona Chat message reads and sends.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspacePersonaChatMessagesRouteContext {
  params: Promise<{
    sessionId: string;
    workspaceId: string;
  }>;
}

// Forwards Persona Chat message list reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspacePersonaChatMessagesRouteContext): Promise<Response> {
  const { sessionId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    request
  );
}

// Forwards Persona Chat user message sends to the Fastify Product API.
export async function POST(request: Request, context: WorkspacePersonaChatMessagesRouteContext): Promise<Response> {
  const { sessionId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    request
  );
}
