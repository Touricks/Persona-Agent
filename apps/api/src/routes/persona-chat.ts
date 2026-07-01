// Persona Chat routes for workspace-scoped session creation.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  startPersonaChatSessionRequestSchema,
  type StartPersonaChatSessionRequest,
  type StartPersonaChatSessionResponse
} from "@persona-memory/contracts";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import type { PersonaChatService } from "../persona-chat-service";
import { registerZodRoute } from "../zod-route";

const workspaceParamsSchema = z
  .object({
    workspaceId: z.string().min(1)
  })
  .strict();

type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;

// Registers Persona Chat session routes.
export function registerPersonaChatRoutes(
  app: FastifyInstance,
  routes: OpenApiRoute[],
  personaChatService: PersonaChatService | undefined
): void {
  registerZodRoute<Record<string, never>, StartPersonaChatSessionRequest, StartPersonaChatSessionResponse, WorkspaceParams>(
    app,
    {
      method: "post",
      url: "/api/workspaces/:workspaceId/persona-chat/sessions",
      operationId: "startPersonaChatSession",
      summary: "Start a Persona Chat session",
      tags: ["persona-chat"],
      responseDescription: "Started Persona Chat session",
      paramsSchema: workspaceParamsSchema,
      bodySchema: startPersonaChatSessionRequestSchema,
      // Starts a durable Persona Chat session and marks the HTTP response as created.
      handler: async ({ params, body, reply }) => {
        const response = await requirePersonaChatService(personaChatService).startSession(params.workspaceId, body);
        reply.status(201);
        return response;
      }
    },
    routes
  );
}

// Resolves the configured Persona Chat service or returns a typed readiness error.
function requirePersonaChatService(personaChatService: PersonaChatService | undefined): PersonaChatService {
  if (personaChatService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Persona Chat service is not configured.");
  }

  return personaChatService;
}
