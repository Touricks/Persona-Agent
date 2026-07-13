// Same-origin proxy for the canonical workspace model-call Trace metadata list.
import { proxyPersonaMemoryApiRequest } from "../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceModelCallListRouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(request: Request, context: WorkspaceModelCallListRouteContext): Promise<Response> {
  const { workspaceId } = await context.params;
  const search = new URL(request.url).search;
  return proxyPersonaMemoryApiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/trace/model-calls${search}`, request);
}
