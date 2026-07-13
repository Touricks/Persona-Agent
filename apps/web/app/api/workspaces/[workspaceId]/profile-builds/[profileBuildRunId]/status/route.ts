// Next route proxy for the narrow Profile Build business-status read.
import { proxyPersonaMemoryApiRequest } from "../../../../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

interface WorkspaceProfileBuildStatusRouteContext {
  params: Promise<{
    profileBuildRunId: string;
    workspaceId: string;
  }>;
}

export async function GET(request: Request, context: WorkspaceProfileBuildStatusRouteContext): Promise<Response> {
  const { profileBuildRunId, workspaceId } = await context.params;
  return proxyPersonaMemoryApiRequest(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/profile-builds/${encodeURIComponent(profileBuildRunId)}/status`,
    request
  );
}
