// Next route proxy for Product API logout.
import { proxyPersonaMemoryApiPost } from "../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

// Forwards session logout to the Fastify Product API.
export async function POST(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiPost("/api/auth/logout", request);
}
