// Zod-powered Fastify route registration helper for Product API parser authority.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError, type z } from "zod";
import { apiErrorFromZodError, type ApiError } from "./errors";
import type { OpenApiRoute } from "./openapi";

export interface ZodRouteDefinition<Query, Body, Response, Params = Record<string, never>> extends OpenApiRoute {
  paramsSchema?: z.ZodType<Params>;
  querySchema?: z.ZodType<Query>;
  bodySchema?: z.ZodType<Body>;
  validationErrorMapper?: (error: ZodError) => ApiError;
  handler: (input: {
    params: Params;
    query: Query;
    body: Body;
    request: FastifyRequest;
    reply: FastifyReply;
  }) => Promise<Response> | Response;
}

// Stores route metadata for callers that use the default registry.
export const registeredApiRoutes: OpenApiRoute[] = [];

// Registers a route with Zod parsing before the handler receives typed input.
export function registerZodRoute<Query, Body, Response, Params = Record<string, never>>(
  app: FastifyInstance,
  definition: ZodRouteDefinition<Query, Body, Response, Params>,
  routeRegistry: OpenApiRoute[] = registeredApiRoutes
): void {
  routeRegistry.push(definition);
  app.route({
    method: definition.method.toUpperCase(),
    url: definition.url,
    handler: async (request, reply) => {
      try {
        return await definition.handler({
          params: definition.paramsSchema === undefined ? ({} as Params) : definition.paramsSchema.parse(request.params),
          query: definition.querySchema === undefined ? ({} as Query) : definition.querySchema.parse(request.query),
          body: definition.bodySchema === undefined ? ({} as Body) : definition.bodySchema.parse(request.body),
          request,
          reply
        });
      } catch (error) {
        if (error instanceof ZodError) {
          throw definition.validationErrorMapper?.(error) ?? apiErrorFromZodError(error);
        }
        throw error;
      }
    }
  });
}
