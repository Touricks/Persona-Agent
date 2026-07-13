// System health, readiness, and OpenAPI routes for the Fastify Product API foundation.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { OpenApiRoute } from "../openapi";
import { registerZodRoute } from "../zod-route";

const healthQuerySchema = z
  .object({
    verbose: z.enum(["true", "false"]).optional().default("false")
  })
  .strict()
  .transform((query) => ({ verbose: query.verbose === "true" }));

export interface SystemHealthResponse {
  status: "ok";
  service: "persona-memory-api";
  timestamp: string;
  verbose: boolean;
}

export interface SystemReadinessResponse {
  status: "ready" | "not_ready";
  service: "persona-memory-api";
  checks: SystemReadinessCheck[];
}

export interface SystemReadinessCheck {
  name: string;
  status: "ready" | "not_ready";
  source: "api-foundation" | "runtime-dependency" | "trace-readiness";
  code?: string;
}

export interface SystemReadinessProvider {
  getChecks(): Promise<readonly SystemReadinessCheck[]>;
}

// Registers dependency-neutral system routes for the API foundation.
export function registerSystemRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  runtimeChecks: readonly SystemReadinessCheck[] = [],
  readinessProvider?: SystemReadinessProvider
): void {
  registerZodRoute(
    app,
    {
      method: "get",
      url: "/api/system/health",
      operationId: "getSystemHealth",
      summary: "Get API system health",
      tags: ["system"],
      responseDescription: "System health",
      querySchema: healthQuerySchema,
      handler: ({ query }): SystemHealthResponse => ({
        status: "ok",
        service: "persona-memory-api",
        timestamp: new Date().toISOString(),
        verbose: query.verbose
      })
    },
    routes
  );

  registerZodRoute(
    app,
    {
      method: "get",
      url: "/api/system/ready",
      operationId: "getSystemReadiness",
      summary: "Get API readiness",
      tags: ["system"],
      responseDescription: "System readiness",
      handler: async (): Promise<SystemReadinessResponse> => {
        const dynamicChecks = readinessProvider === undefined ? [] : await readinessProvider.getChecks();
        const checks: SystemReadinessCheck[] = [
          {
            name: "fastify",
            status: "ready",
            source: "api-foundation"
          },
          {
            name: "zod-route-parser",
            status: "ready",
            source: "api-foundation"
          },
          {
            name: "openapi-export",
            status: "ready",
            source: "api-foundation"
          },
          ...runtimeChecks,
          ...dynamicChecks
        ];
        return {
          status: checks.every((check) => check.status === "ready") ? "ready" : "not_ready",
          service: "persona-memory-api",
          checks
        };
      }
    },
    routes
  );
}
