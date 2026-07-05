// Next route proxy for Product API user registration.
import { proxyPersonaMemoryApiPost } from "../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

// Forwards account registration to the Fastify Product API.
export async function POST(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiPost("/api/auth/register", request);
}
