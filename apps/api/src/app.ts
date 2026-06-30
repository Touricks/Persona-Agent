// Fastify app factory for the PersonaMemory v10 Product API foundation.
import Fastify, { type FastifyInstance } from "fastify";
import { buildOpenApiDocument, type OpenApiRoute } from "./openapi";
import { registerApiErrorHandler } from "./errors";
import type { AgentChatTranscriptImportService } from "./agent-chat-transcript-import-service";
import type { ProfileBuildService } from "./profile-build-service";
import type { RoleBindingService } from "./role-binding-service";
import { registerAgentChatImportRoutes } from "./routes/agent-chat-imports";
import { registerProfileBuildRoutes } from "./routes/profile-builds";
import { registerRoleRoutes } from "./routes/roles";
import { registerSystemRoutes } from "./routes/system";
import { registerWorkspaceRoutes } from "./routes/workspaces";
import type { SourceImportService } from "./source-import-service";

export interface CreateApiAppOptions {
  logger?: boolean;
  agentChatTranscriptImportService?: AgentChatTranscriptImportService;
  profileBuildService?: ProfileBuildService;
  roleBindingService?: RoleBindingService;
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
  registerRoleRoutes(app, routes, options.roleBindingService);
  registerProfileBuildRoutes(app, routes, options.profileBuildService);
  registerAgentChatImportRoutes(app, routes, options.agentChatTranscriptImportService);
  app.get("/openapi.json", async () => buildOpenApiDocument(routes));

  await app.ready();
  return app;
}
