// Fastify app factory for the PersonaMemory v10 Product API foundation.
import fastifyCookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { buildOpenApiDocument, type OpenApiRoute } from "./openapi";
import { registerApiErrorHandler } from "./errors";
import type { AgentChatTranscriptImportService } from "./agent-chat-transcript-import-service";
import type { AuthService } from "./auth-service";
import type { ApiAuthContext } from "./auth-guard";
import type { PersonaChatService } from "./persona-chat-service";
import type { ProfileBuildService } from "./profile-build-service";
import type { ProfilePreviewService } from "./profile-preview-service";
import type { RoleBindingService } from "./role-binding-service";
import { registerAgentChatImportRoutes } from "./routes/agent-chat-imports";
import { registerAuthRoutes } from "./routes/auth";
import { registerPersonaChatRoutes } from "./routes/persona-chat";
import { registerProfileBuildRoutes } from "./routes/profile-builds";
import { registerProfilePreviewRoutes } from "./routes/profile-preview";
import { registerRoleRoutes } from "./routes/roles";
import { registerSystemRoutes } from "./routes/system";
import { registerWorkspaceModelCallTraceRoutes } from "./routes/workspace-model-calls";
import { registerTransferRoutes } from "./routes/transfer";
import { registerWorkspaceRoutes } from "./routes/workspaces";
import type { SystemReadinessCheck, SystemReadinessProvider } from "./routes/system";
import type { SourceImportService } from "./source-import-service";
import type { WorkspaceModelCallTraceService } from "./workspace-model-call-trace-service";
import type { TransferService } from "./transfer-service";
import type { WorkspaceService } from "./workspace-service";

export const serviceAccountUserId = "user_service_eval";

export interface CreateApiAppOptions {
  logger?: boolean;
  agentChatTranscriptImportService?: AgentChatTranscriptImportService;
  authService?: AuthService;
  serviceAccountToken?: string;
  personaChatService?: PersonaChatService;
  profileBuildService?: ProfileBuildService;
  profilePreviewService?: ProfilePreviewService;
  roleBindingService?: RoleBindingService;
  sourceImportService?: SourceImportService;
  workspaceModelCallTraceService?: WorkspaceModelCallTraceService;
  transferService?: TransferService;
  workspaceService?: WorkspaceService;
  readinessChecks?: readonly SystemReadinessCheck[];
  readinessProvider?: SystemReadinessProvider;
}

// Creates the Fastify app without binding a network port.
export async function createApiApp(options: CreateApiAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false
  });
  const routes: OpenApiRoute[] = [];
  const authContext: ApiAuthContext = {
    ...(options.authService === undefined ? {} : { authService: options.authService }),
    ...(options.serviceAccountToken === undefined ? {} : { serviceAccountToken: options.serviceAccountToken }),
    serviceAccountUserId
  };

  await app.register(fastifyCookie);
  registerApiErrorHandler(app);
  registerSystemRoutes(app, routes, options.readinessChecks, options.readinessProvider);
  registerAuthRoutes(app, routes, options.authService);
  registerWorkspaceRoutes(app, routes, authContext, options.workspaceService, options.sourceImportService);
  registerRoleRoutes(app, routes, authContext, options.workspaceService, options.roleBindingService);
  registerProfileBuildRoutes(app, routes, authContext, options.workspaceService, options.profileBuildService);
  registerProfilePreviewRoutes(app, routes, authContext, options.workspaceService, options.profilePreviewService);
  registerPersonaChatRoutes(app, routes, authContext, options.workspaceService, options.personaChatService);
  registerAgentChatImportRoutes(app, routes, authContext, options.workspaceService, options.agentChatTranscriptImportService);
  // S3 clean cutover: only canonical workspace model-call Trace routes are active. The retired
  // mixed audit routes are deliberately not registered and cannot provide a fallback data source.
  registerWorkspaceModelCallTraceRoutes(app, routes, authContext, options.workspaceService, options.workspaceModelCallTraceService);
  registerTransferRoutes(app, routes, authContext, options.workspaceService, options.transferService);
  app.get("/openapi.json", async () => buildOpenApiDocument(routes));

  await app.ready();
  return app;
}
