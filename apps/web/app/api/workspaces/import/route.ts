// Next route proxy for Product API workspace transfer-file import (ADR-020).
import { proxyPersonaMemoryApiPost } from "../../../../src/import/import-api-proxy";

export const dynamic = "force-dynamic";

// Forwards workspace transfer imports to the Fastify Product API.
export async function POST(request: Request): Promise<Response> {
  return proxyPersonaMemoryApiPost("/api/workspaces/import", request);
}
