// Fastify app factory for the PersonaMemory v10 Product API foundation.
import Fastify, { type FastifyInstance } from "fastify";
import { buildOpenApiDocument, type OpenApiRoute } from "./openapi";
import { registerApiErrorHandler } from "./errors";
import { registerSystemRoutes } from "./routes/system";
import { registerWorkspaceRoutes } from "./routes/workspaces";
import type { SourceImportService } from "./source-import-service";

export interface CreateApiAppOptions {
  logger?: boolean;
  sourceImportService?: SourceImportService;
}

// Creates the Fastify app without binding a network port.
export async function createApiApp(options: CreateApiAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false
  });
  const routes: OpenApiRoute[] = [];

  registerApiErrorHandler(app);
  registerSystemRoutes(app, routes);
  registerWorkspaceRoutes(app, routes, options.sourceImportService);
  app.get("/openapi.json", async () => buildOpenApiDocument(routes));

  await app.ready();
  return app;
}
