// OpenAPI document builder for registered Fastify Product API routes.
export interface OpenApiRoute {
  method: "delete" | "get" | "patch" | "post" | "put";
  url: string;
  operationId: string;
  summary: string;
  tags: string[];
  responseDescription: string;
}

export interface OpenApiDocument {
  openapi: "3.1.0";
  info: {
    title: string;
    version: string;
  };
  paths: Record<string, Record<string, unknown>>;
}

// Builds an OpenAPI document from registered route metadata.
export function buildOpenApiDocument(routes: readonly OpenApiRoute[]): OpenApiDocument {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of routes) {
    paths[route.url] = {
      ...(paths[route.url] ?? {}),
      [route.method]: {
        operationId: route.operationId,
        summary: route.summary,
        tags: route.tags,
        responses: {
          200: {
            description: route.responseDescription,
            content: {
              "application/json": {
                schema: { type: "object" }
              }
            }
          }
        }
      }
    };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "PersonaMemory Product API",
      version: "0.0.0"
    },
    paths
  };
}
