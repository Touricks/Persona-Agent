// Same-origin Next route proxy helpers for PersonaMemory Product API imports.
const defaultProductApiBaseUrl = "http://127.0.0.1:8787";

// Proxies a JSON POST request to the Fastify Product API.
export async function proxyPersonaMemoryApiPost(path: string, request: Request): Promise<Response> {
  const upstreamUrl = new URL(path, resolveServerPersonaMemoryApiBaseUrl()).toString();
  const requestBody = await request.text();
  const response = await fetch(upstreamUrl, {
    method: "POST",
    headers: {
      "content-type": request.headers.get("content-type") ?? "application/json"
    },
    body: requestBody,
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

// Resolves the server-side Fastify API base URL used by Next proxy routes.
function resolveServerPersonaMemoryApiBaseUrl(): string {
  return (
    process.env.PERSONA_MEMORY_API_BASE_URL ??
    process.env.NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL ??
    defaultProductApiBaseUrl
  );
}
