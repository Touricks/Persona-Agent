import type { Context, Hono } from "hono";
import {
  apiErrorResponseSchema,
  personaCommitBuildRequestSchema,
  personaCommitBuildResponseSchema,
  personaDocumentBuildRequestSchema,
  personaDocumentBuildResponseSchema,
  personaRestoreRequestSchema,
  personaRestoreResponseSchema
} from "@persona-agent/contracts";
import { assemblePersonaDocument, createPersonaCommit, restorePersonaCommit } from "@persona-agent/persona-core";

import { parseJson } from "../middleware/validation.js";

export function mountPersonaRoutes(app: Hono): void {
  app.post("/api/workspaces/:workspaceId/persona-commits/build", async (c) => {
    const parsed = await parseJson(c, personaCommitBuildRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const result = createPersonaCommit({
      workspaceId: c.req.param("workspaceId"),
      ...(parsed.data.parentCommit ? { parentCommit: parsed.data.parentCommit } : {}),
      currentHead: parsed.data.currentHead,
      trigger: parsed.data.trigger,
      sourceManifest: parsed.data.sourceManifest,
      pipelineManifest: parsed.data.pipelineManifest,
      snapshotSeeds: parsed.data.snapshotSeeds,
      createdAt: parsed.data.createdAt ?? new Date().toISOString()
    });

    if (!result.ok) {
      return commitError(c, result.error.message);
    }

    return c.json(
      personaCommitBuildResponseSchema.parse({
        data: {
          commit: result.commit,
          snapshots: result.snapshots,
          head: result.head
        }
      })
    );
  });

  app.post("/api/workspaces/:workspaceId/persona-documents/build", async (c) => {
    const parsed = await parseJson(c, personaDocumentBuildRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const personaDocument = assemblePersonaDocument({
      commit: parsed.data.commit,
      snapshot: parsed.data.snapshot,
      generatedAt: parsed.data.generatedAt ?? new Date().toISOString()
    });

    return c.json(personaDocumentBuildResponseSchema.parse({ data: { personaDocument } }));
  });

  app.post("/api/workspaces/:workspaceId/persona-commits/restore", async (c) => {
    const parsed = await parseJson(c, personaRestoreRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const result = restorePersonaCommit({
      workspaceId: c.req.param("workspaceId"),
      currentCommit: parsed.data.currentCommit,
      currentHead: parsed.data.currentHead,
      targetCommit: parsed.data.targetCommit,
      targetSnapshots: parsed.data.targetSnapshots,
      restoredAt: parsed.data.restoredAt ?? new Date().toISOString()
    });

    if (!result.ok) {
      return commitError(c, result.error.message);
    }

    return c.json(
      personaRestoreResponseSchema.parse({
        data: {
          commit: result.commit,
          snapshots: result.snapshots,
          head: result.head
        }
      })
    );
  });
}

function commitError(c: Context, message: string) {
  return c.json(
    apiErrorResponseSchema.parse({
      error: {
        code: "commit_failed",
        message,
        recoverability: "revise_input",
        details: []
      }
    }),
    400
  );
}
