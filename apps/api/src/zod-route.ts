// Zod-powered Fastify route registration helper for Product API parser authority.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError, type z } from "zod";
import { apiErrorFromZodError } from "./errors";
import type { OpenApiRoute } from "./openapi";

export interface ZodRouteDefinition<Query, Body, Response> extends OpenApiRoute {
  querySchema?: z.ZodType<Query>;
  bodySchema?: z.ZodType<Body>;
  handler: (input: {
    query: Query;
    body: Body;
    request: FastifyRequest;
    reply: FastifyReply;
  }) => Promise<Response> | Response;
}

// Stores route metadata for callers that use the default registry.
export const registeredApiRoutes: OpenApiRoute[] = [];

// Registers a route with Zod parsing before the handler receives typed input.
export function registerZodRoute<Query, Body, Response>(
  app: FastifyInstance,
  definition: ZodRouteDefinition<Query, Body, Response>,
  routeRegistry: OpenApiRoute[] = registeredApiRoutes
): void {
  routeRegistry.push(definition);
  app.route({
    method: definition.method.toUpperCase(),
    url: definition.url,
    handler: async (request, reply) => {
      try {
        return await definition.handler({
          query: definition.querySchema === undefined ? ({} as Query) : definition.querySchema.parse(request.query),
          body: definition.bodySchema === undefined ? ({} as Body) : definition.bodySchema.parse(request.body),
          request,
          reply
        });
      } catch (error) {
        if (error instanceof ZodError) {
          throw apiErrorFromZodError(error);
        }
        throw error;
      }
    }
  });
}
