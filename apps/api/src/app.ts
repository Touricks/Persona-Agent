// Fastify app factory for the PersonaMemory v10 Product API foundation.
import Fastify, { type FastifyInstance } from "fastify";
import { buildOpenApiDocument, type OpenApiRoute } from "./openapi";
import { registerApiErrorHandler } from "./errors";
import type { AgentChatTranscriptImportService } from "./agent-chat-transcript-import-service";
import type { PersonaChatService } from "./persona-chat-service";
import type { ProfileBuildService } from "./profile-build-service";
import type { ProfilePreviewService } from "./profile-preview-service";
import type { RoleBindingService } from "./role-binding-service";
import { registerAgentChatImportRoutes } from "./routes/agent-chat-imports";
import { registerPersonaChatRoutes } from "./routes/persona-chat";
import { registerProfileBuildRoutes } from "./routes/profile-builds";
import { registerProfilePreviewRoutes } from "./routes/profile-preview";
import { registerRoleRoutes } from "./routes/roles";
import { registerSystemRoutes } from "./routes/system";
import { registerTraceConsoleRoutes } from "./routes/trace-console";
import { registerWorkspaceRoutes } from "./routes/workspaces";
import type { SystemReadinessCheck } from "./routes/system";
import type { SourceImportService } from "./source-import-service";
import type { TraceConsoleService } from "./trace-console-service";
import type { WorkspaceService } from "./workspace-service";

export interface CreateApiAppOptions {
  logger?: boolean;
  agentChatTranscriptImportService?: AgentChatTranscriptImportService;
  personaChatService?: PersonaChatService;
  profileBuildService?: ProfileBuildService;
  profilePreviewService?: ProfilePreviewService;
  roleBindingService?: RoleBindingService;
  sourceImportService?: SourceImportService;
  traceConsoleService?: TraceConsoleService;
  workspaceService?: WorkspaceService;
  readinessChecks?: readonly SystemReadinessCheck[];
}

// Creates the Fastify app without binding a network port.
export async function createApiApp(options: CreateApiAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false
  });
  const routes: OpenApiRoute[] = [];

  registerApiErrorHandler(app);
  registerSystemRoutes(app, routes, options.readinessChecks);
  registerWorkspaceRoutes(app, routes, options.workspaceService, options.sourceImportService);
  registerRoleRoutes(app, routes, options.roleBindingService);
  registerProfileBuildRoutes(app, routes, options.profileBuildService);
  registerProfilePreviewRoutes(app, routes, options.profilePreviewService);
  registerPersonaChatRoutes(app, routes, options.personaChatService);
  registerAgentChatImportRoutes(app, routes, options.agentChatTranscriptImportService);
  registerTraceConsoleRoutes(app, routes, options.traceConsoleService);
  app.get("/openapi.json", async () => buildOpenApiDocument(routes));

  await app.ready();
  return app;
}
