// Next route proxy for Product API Profile Build trace detail with explainability mapping.
import { traceConsoleProfileBuildDetailResponseSchema } from "@persona-memory/contracts";
import { proxyPersonaMemoryApiJsonTransform } from "../../../../../../../src/import/import-api-proxy";
import { buildProfileBuildExplainabilityResponse } from "../../../../../../../src/profile/profile-build-explainability";

export const dynamic = "force-dynamic";

interface WorkspaceProfileBuildTraceRouteContext {
  params: Promise<{
    profileBuildRunId: string;
    workspaceId: string;
  }>;
}

// Reads persisted Profile Build trace detail from Fastify and adds UI explainability fields.
export async function GET(request: Request, context: WorkspaceProfileBuildTraceRouteContext): Promise<Response> {
  const { profileBuildRunId, workspaceId } = await context.params;

  return proxyPersonaMemoryApiJsonTransform(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(profileBuildRunId)}`,
    request,
    (body) => buildProfileBuildExplainabilityResponse(traceConsoleProfileBuildDetailResponseSchema.parse(body))
  );
}
