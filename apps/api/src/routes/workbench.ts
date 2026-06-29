import type { Context, Hono } from "hono";
import {
  apiErrorResponseSchema,
  personIdSchema,
  personaRepositoryCommitIdSchema,
  workbenchCommitRunRequestSchema,
  workbenchEvidenceTraceResponseSchema,
  workbenchReadinessResponseSchema,
  workspaceIdSchema
} from "@persona-agent/contracts";

import { parseJson } from "../middleware/validation.js";
import { createDefaultPersonaDependencies, type PersonaRouteOptions } from "./persona.js";
import { buildWorkbenchEvidenceTrace, buildWorkbenchReadiness } from "../services/workbench-readiness.js";

export function mountWorkbenchRoutes(app: Hono, options: PersonaRouteOptions = {}): void {
  const dependencies = options.persona ?? createDefaultPersonaDependencies();

  app.get("/api/workspaces/:workspaceId/workbench/personas/:personId/readiness", async (c) => {
    await dependencies.ensureReady?.();
    const workspaceId = workspaceIdSchema.parse(c.req.param("workspaceId"));
    const personId = personIdSchema.parse(c.req.param("personId"));
    const readiness = await buildWorkbenchReadiness(
      { personaRepository: dependencies.personaRepository },
      { workspaceId, personId }
    );
    return c.json(workbenchReadinessResponseSchema.parse({ data: readiness }));
  });

  app.get("/api/workspaces/:workspaceId/workbench/personas/:personId/evidence-trace", async (c) => {
    await dependencies.ensureReady?.();
    const workspaceId = workspaceIdSchema.parse(c.req.param("workspaceId"));
    const personId = personIdSchema.parse(c.req.param("personId"));
    const personaCommitIdRaw = c.req.query("personaCommitId");
    const personaCommitId = personaCommitIdRaw ? personaRepositoryCommitIdSchema.parse(personaCommitIdRaw) : undefined;
    const trace = await buildWorkbenchEvidenceTrace(
      { personaRepository: dependencies.personaRepository },
      {
        workspaceId,
        personId,
        ...(personaCommitId ? { personaCommitId } : {})
      }
    );
    return c.json(workbenchEvidenceTraceResponseSchema.parse({ data: trace }));
  });

  app.post("/api/workspaces/:workspaceId/workbench/personas/:personId/commit-runs", async (c) => {
    const parsed = await parseJson(c, workbenchCommitRunRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    await dependencies.ensureReady?.();
    const workspaceId = workspaceIdSchema.parse(c.req.param("workspaceId"));
    const personId = personIdSchema.parse(c.req.param("personId"));
    const readiness = await buildWorkbenchReadiness(
      { personaRepository: dependencies.personaRepository },
      { workspaceId, personId }
    );
    return workbenchBoundary(c, readiness.blockers.length ? readiness.blockers : [
      {
        code: "commit_run_blocked",
        module: "Aggregation",
        message: "Data-backed commit runs require persisted aggregation inputs; manual snapshot seeds are not accepted.",
        recoverability: "user_action_required"
      }
    ]);
  });
}

function workbenchBoundary(c: Context, details: unknown[]) {
  return c.json(
    apiErrorResponseSchema.parse({
      error: {
        code: "boundary_violation",
        message: "Workbench commit run is blocked by data-backed prerequisites.",
        recoverability: "revise_input",
        details
      }
    }),
    409
  );
}
