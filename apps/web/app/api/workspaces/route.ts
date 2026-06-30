// Next route proxy for Product API workspace creation.
import { proxyPersonaMemoryApiPost, proxyPersonaMemoryApiRequest } from "../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

// Forwards workspace catalog reads to the Fastify Product API.
export async function GET(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiRequest("/api/workspaces", request);
}

// Forwards workspace creation to the Fastify Product API.
export async function POST(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiPost("/api/workspaces", request);
}
