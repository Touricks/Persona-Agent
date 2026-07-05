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
    headers: buildProxyResponseHeaders(response)
  });
}

// Proxies a JSON POST request to the Fastify Product API.
export async function proxyPersonaMemoryApiPost(path: string, request: Request): Promise<Response> {
  return proxyPersonaMemoryApiRequest(path, request);
}

// Proxies a Product API JSON response and maps successful payloads through a read-only adapter.
export async function proxyPersonaMemoryApiJsonTransform(
  path: string,
  request: Request,
  transform: (body: unknown) => unknown
): Promise<Response> {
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
  if (!response.ok) {
    return new Response(responseBody, {
      status: response.status,
      headers: buildProxyResponseHeaders(response)
    });
  }

  try {
    const transformedBody = transform(parseProxyJson(responseBody));

    return Response.json(transformedBody, { status: response.status, headers: buildProxyResponseHeaders(response) });
  } catch (error) {
    return buildProxyResponseTransformError(error);
  }
}

// Resolves the server-side Fastify API base URL used by Next proxy routes.
function resolveServerPersonaMemoryApiBaseUrl(): string {
  return (
    process.env.PERSONA_MEMORY_API_BASE_URL ??
    process.env.NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL ??
    defaultProductApiBaseUrl
  );
}

// Builds upstream request headers without declaring JSON for empty bodies, forwarding the session cookie for auth.
function buildProxyRequestHeaders(request: Request, requestBody: string | undefined): Headers {
  const headers = new Headers();
  if (requestBody !== undefined) {
    headers.set("content-type", request.headers.get("content-type") ?? "application/json");
  }

  const cookie = request.headers.get("cookie");
  if (cookie !== null) {
    headers.set("cookie", cookie);
  }

  return headers;
}

// Builds proxied response headers, passing through every Set-Cookie header from the upstream Fastify response.
function buildProxyResponseHeaders(upstreamResponse: Response): Headers {
  const headers = new Headers();
  headers.set("content-type", upstreamResponse.headers.get("content-type") ?? "application/json");
  for (const setCookieValue of upstreamResponse.headers.getSetCookie()) {
    headers.append("set-cookie", setCookieValue);
  }

  return headers;
}

// Parses upstream JSON so route-local transforms can stay explicit and validated.
function parseProxyJson(responseBody: string): unknown {
  if (responseBody.length === 0) {
    return {};
  }

  return JSON.parse(responseBody);
}

// Builds a typed proxy error when a successful upstream response does not match the web contract.
function buildProxyResponseTransformError(error: unknown): Response {
  const issues = normalizeProxyTransformIssues(error);

  return Response.json(
    {
      error: {
        code: "UPSTREAM_RESPONSE_PARSE_ERROR",
        message: "Product API returned an unexpected response shape.",
        issues
      }
    },
    { status: 502 }
  );
}

// Normalizes parser issues without coupling the proxy helper to a specific validation library.
function normalizeProxyTransformIssues(error: unknown): Array<{ path: string; message: string }> {
  if (typeof error !== "object" || error === null || !("issues" in error)) {
    return [];
  }

  const issues = (error as { issues?: unknown }).issues;
  if (!Array.isArray(issues)) {
    return [];
  }

  return issues.flatMap((issue) => {
    if (typeof issue !== "object" || issue === null) {
      return [];
    }

    const candidate = issue as { path?: unknown; message?: unknown };
    if (!Array.isArray(candidate.path) || typeof candidate.message !== "string") {
      return [];
    }

    return [
      {
        path: candidate.path.join("."),
        message: candidate.message
      }
    ];
  });
}

// Reads request body only for HTTP methods that can carry JSON payloads.
async function readProxyRequestBody(request: Request): Promise<string | undefined> {
  if (request.method === "GET" || request.method === "HEAD") {
    return undefined;
  }

  const requestBody = await request.text();

  return requestBody.length === 0 ? undefined : requestBody;
}
