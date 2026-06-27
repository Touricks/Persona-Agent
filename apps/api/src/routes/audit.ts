import type { Hono } from "hono";
import { personaAuditResponseSchema } from "@persona-agent/contracts";

import { routeRegistryEntries } from "./index.js";
import { createDefaultPersonaDependencies, type PersonaRouteOptions } from "./persona.js";

const contractSurface = [
  "SourceDocument",
  "CanonicalInputMessage",
  "CanonicalTimelineMessage",
  "PersonEntity",
  "SpeakerPersonBinding",
  "AnalysisLens",
  "EvidenceWindow",
  "CandidateObservation",
  "EvidenceRef",
  "ObservationRecord",
  "PersonEvidenceIndex",
  "PersonaSnapshot",
  "PersonaRepositoryCommit",
  "PersonaHead",
  "PersonaDocument",
  "NumericContentGuardPolicy"
] as const;

const guardrails = [
  "External provider availability is checked before provider-backed execution.",
  "Persona reads use explicit commit ids or the active head.",
  "Restore creates a new commit and preserves historical commits.",
  "Runtime UX chains use API responses instead of embedded sample records."
] as const;

export function mountAuditRoutes(app: Hono, options: PersonaRouteOptions = {}): void {
  const dependencies = options.persona ?? createDefaultPersonaDependencies();

  app.get("/api/workspaces/:workspaceId/audit", async (c) => {
    await dependencies.ensureReady?.();
    const workspaceId = c.req.param("workspaceId");
    const commits = await dependencies.personaRepository.listCommits(workspaceId);
    return c.json(
      personaAuditResponseSchema.parse({
        data: {
          workspaceId,
          routes: routeRegistryEntries.map((entry) => entry.path),
          contractSurface: [...contractSurface],
          guardrails: [...guardrails],
          commits
        }
      })
    );
  });
}
