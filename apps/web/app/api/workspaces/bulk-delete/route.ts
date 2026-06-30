// Next route proxy for Product API workspace bulk deletion.
import { proxyPersonaMemoryApiPost } from "../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

// Forwards workspace bulk deletes to the Fastify Product API.
export async function POST(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiPost("/api/workspaces/bulk-delete", request);
}
