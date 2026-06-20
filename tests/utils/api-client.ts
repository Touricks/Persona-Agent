export interface RequestableApp {
  request(input: RequestInfo | URL, init?: RequestInit): Response | Promise<Response>;
}

export interface ApiTestClient {
  get(path: string): Promise<Response>;
  post(path: string, body?: unknown): Promise<Response>;
  put(path: string, body?: unknown): Promise<Response>;
  patch(path: string, body?: unknown): Promise<Response>;
}

function jsonRequest(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: {
      "Content-Type": "application/json"
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  };
}

export function createApiTestClient(app: RequestableApp): ApiTestClient {
  return {
    get: (path) => app.request(path, { method: "GET" }),
    post: (path, body) => app.request(path, jsonRequest("POST", body)),
    put: (path, body) => app.request(path, jsonRequest("PUT", body)),
    patch: (path, body) => app.request(path, jsonRequest("PATCH", body))
  };
}
