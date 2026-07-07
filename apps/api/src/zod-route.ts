// Zod-powered Fastify route registration helper for Product API parser authority.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError, type z } from "zod";
import { ApiError, apiErrorFromZodError } from "./errors";
import type { OpenApiRoute } from "./openapi";

export interface ZodRouteDefinition<Query, Body, Response, Params = Record<string, never>> extends OpenApiRoute {
  paramsSchema?: z.ZodType<Params>;
  querySchema?: z.ZodType<Query>;
  bodySchema?: z.ZodType<Body>;
  // Route-level payload cap; oversized bodies map to the typed 413 file_too_large error instead of
  // Fastify's bare FST_ERR_CTP_BODY_TOO_LARGE (Transfer import routes, ADR-020 Q2).
  bodyLimit?: number;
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
    ...(definition.bodyLimit === undefined
      ? {}
      : {
          bodyLimit: definition.bodyLimit,
          // Fastify raises FST_ERR_CTP_BODY_TOO_LARGE before the handler runs; rethrowing the typed
          // error hands it to the app-level ApiError envelope handler.
          errorHandler: (error: Error & { code?: string }) => {
            if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
              throw new ApiError(413, "file_too_large", "The uploaded file exceeds the 20MB transfer limit.");
            }
            throw error;
          }
        }),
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
