// Fastify app factory for the PersonaMemory v10 Product API foundation.
import Fastify, { type FastifyInstance } from "fastify";
import { buildOpenApiDocument, type OpenApiRoute } from "./openapi";
import { registerApiErrorHandler } from "./errors";
import { registerSystemRoutes } from "./routes/system";

export interface CreateApiAppOptions {
  logger?: boolean;
}

// Creates the Fastify app without binding a network port.
export async function createApiApp(options: CreateApiAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false
  });
  const routes: OpenApiRoute[] = [];

  registerApiErrorHandler(app);
  registerSystemRoutes(app, routes);
  app.get("/openapi.json", async () => buildOpenApiDocument(routes));

  await app.ready();
  return app;
}
