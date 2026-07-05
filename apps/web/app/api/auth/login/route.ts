// Next route proxy for Product API login.
import { proxyPersonaMemoryApiPost } from "../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

// Forwards credential login to the Fastify Product API.
export async function POST(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiPost("/api/auth/login", request);
}
