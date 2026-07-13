// Same-origin proxy for one canonical workspace model-call Trace detail.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceModelCallDetailRouteContext {
  params: Promise<{ modelCallId: string; workspaceId: string }>;
}

export async function GET(request: Request, context: WorkspaceModelCallDetailRouteContext): Promise<Response> {
  const { modelCallId, workspaceId } = await context.params;
  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/model-calls/${encodeURIComponent(modelCallId)}`,
    request
  );
}
