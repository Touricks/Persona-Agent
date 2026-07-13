// Network server entrypoint for the PersonaMemory Fastify Product API.
import type { FastifyInstance } from "fastify";
import { createApiApp } from "./app";
import {
  createApiRuntimeServices,
  loadEnvLocal,
  type CreateApiRuntimeServicesOptions
} from "./runtime-services";

export interface CreateRuntimeApiAppOptions extends CreateApiRuntimeServicesOptions {
  cwd?: string;
  loadEnvLocal?: boolean;
  logger?: boolean;
}

export interface RuntimeApiApp {
  app: FastifyInstance;
  close(): Promise<void>;
}

// Creates the network API app with real runtime services injected.
export async function createRuntimeApiApp(options: CreateRuntimeApiAppOptions = {}): Promise<RuntimeApiApp> {
  const env = options.env ?? process.env;
  if (options.loadEnvLocal !== false) {
    loadEnvLocal(options.cwd === undefined ? { env } : { cwd: options.cwd, env });
  }

  const runtimeServiceOptions: CreateApiRuntimeServicesOptions = { env };
  if (options.pool !== undefined) {
    runtimeServiceOptions.pool = options.pool;
  }
  if (options.artifactStore !== undefined) {
    runtimeServiceOptions.artifactStore = options.artifactStore;
  }
  if (options.chatSessionSummarizer !== undefined) {
    runtimeServiceOptions.chatSessionSummarizer = options.chatSessionSummarizer;
  }
  const runtimeServices = createApiRuntimeServices(runtimeServiceOptions);
  // Self-heal the artifact backend (e.g. create the S3/MinIO bucket) before serving so a fresh
  // environment does not depend on an external provisioning step. Throws fail the boot loudly.
  await runtimeServices.artifactStore.ensureBucket?.();
  const app = await createApiApp({
    logger: options.logger ?? true,
    agentChatTranscriptImportService: runtimeServices.agentChatTranscriptImportService,
    authService: runtimeServices.authService,
    ...(runtimeServices.serviceAccountToken === undefined ? {} : { serviceAccountToken: runtimeServices.serviceAccountToken }),
    personaChatService: runtimeServices.personaChatService,
    profileBuildService: runtimeServices.profileBuildService,
    profilePreviewService: runtimeServices.profilePreviewService,
    roleBindingService: runtimeServices.roleBindingService,
    workspaceService: runtimeServices.workspaceService,
    sourceImportService: runtimeServices.sourceImportService,
    workspaceModelCallTraceService: runtimeServices.workspaceModelCallTraceService,
    transferService: runtimeServices.transferService,
    readinessChecks: runtimeServices.readinessChecks,
    readinessProvider: runtimeServices.readinessProvider
  });

  return {
    app,
    close: async () => {
      await app.close();
      await runtimeServices.close();
    }
  };
}

// Starts the Fastify API server when this module is executed directly.
export async function startApiServer(): Promise<void> {
  const runtimeApp = await createRuntimeApiApp({ logger: true });
  const port = Number.parseInt(process.env.API_PORT ?? "8787", 10);
  const host = process.env.API_HOST ?? "127.0.0.1";

  try {
    await runtimeApp.app.listen({ port, host });
    registerProcessShutdown(runtimeApp.close);
  } catch (error) {
    await runtimeApp.close();
    throw error;
  }
}

// Closes runtime resources when the local server receives a terminal signal.
function registerProcessShutdown(close: () => Promise<void>): void {
  let closing = false;
  const shutdown = (): void => {
    if (closing) {
      return;
    }

    closing = true;
    void close().finally(() => process.exit(0));
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1]?.endsWith("server.ts") === true) {
  await startApiServer();
}
