// Next route proxy for Product API workspace creation.
import { proxyPersonaMemoryApiPost } from "../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

// Forwards workspace creation to the Fastify Product API.
export async function POST(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiPost("/api/workspaces", request);
}
