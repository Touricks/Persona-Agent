// Next route proxy for reading the current Product API session.
import { proxyPersonaMemoryApiRequest } from "../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

// Forwards the current session read to the Fastify Product API.
export async function GET(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiRequest("/api/auth/session", request);
}
