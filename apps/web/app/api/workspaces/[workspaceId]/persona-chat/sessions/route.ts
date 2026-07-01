// Next route proxy for Product API Persona Chat session starts.
import { proxyPersonaMemoryApiRequest } from "../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspacePersonaChatSessionRouteContext {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Forwards Persona Chat session starts to the Fastify Product API.
export async function POST(request: Request, context: WorkspacePersonaChatSessionRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions`, request);
}

// Forwards Persona Chat session list reads to the Fastify Product API.
export async function GET(request: Request, context: WorkspacePersonaChatSessionRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;

  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions`, request);
}
