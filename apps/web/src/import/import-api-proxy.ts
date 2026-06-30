// Same-origin Next route proxy helpers for PersonaMemory Product API imports.
const defaultProductApiBaseUrl = "http://127.0.0.1:8787";

// Proxies a JSON request to the Fastify Product API.
export async function proxyPersonaMemoryApiRequest(path: string, request: Request): Promise<Response> {
  const upstreamUrl = new URL(path, resolveServerPersonaMemoryApiBaseUrl()).toString();
  const requestBody = await readProxyRequestBody(request);
  const requestHeaders = buildProxyRequestHeaders(request, requestBody);
  const response = await fetch(upstreamUrl, {
    method: request.method,
    headers: requestHeaders,
    ...(requestBody === undefined ? {} : { body: requestBody }),
    cache: "no-store"
  });
  const responseBody = await response.text();

  return new Response(responseBody, {
    status: response.status,
    headers: {
      "content-type": response.headers.get("content-type") ?? "application/json"
    }
  });
}

// Proxies a JSON POST request to the Fastify Product API.
export async function proxyPersonaMemoryApiPost(path: string, request: Request): Promise<Response> {
  return proxyPersonaMemoryApiRequest(path, request);
}

// Resolves the server-side Fastify API base URL used by Next proxy routes.
function resolveServerPersonaMemoryApiBaseUrl(): string {
  return (
    process.env.PERSONA_MEMORY_API_BASE_URL ??
    process.env.NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL ??
    defaultProductApiBaseUrl
  );
}

// Builds upstream request headers without declaring JSON for empty bodies.
function buildProxyRequestHeaders(request: Request, requestBody: string | undefined): Headers {
  const headers = new Headers();
  if (requestBody !== undefined) {
    headers.set("content-type", request.headers.get("content-type") ?? "application/json");
  }

  return headers;
}

// Reads request body only for HTTP methods that can carry JSON payloads.
async function readProxyRequestBody(request: Request): Promise<string | undefined> {
  if (request.method === "GET" || request.method === "HEAD") {
    return undefined;
  }

  const requestBody = await request.text();

  return requestBody.length === 0 ? undefined : requestBody;
}
