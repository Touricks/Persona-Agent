import type { Context, Hono } from "hono";
import {
  apiErrorResponseSchema,
  personaCommitAuditResponseSchema,
  personaCommitBuildRequestSchema,
  personaCommitBuildResponseSchema,
  personaDocumentBuildRequestSchema,
  personaDocumentBuildResponseSchema,
  personaRestoreRequestSchema,
  personaRestoreResponseSchema,
  workspaceIdSchema
} from "@persona-agent/contracts";
import {
  createPostgresPersonaRepository,
  getDb,
  runCoreMigrations,
  type PersonaRepository
} from "@persona-agent/db";
import { assemblePersonaDocument, createPersonaCommit, restorePersonaCommit } from "@persona-agent/persona-core";

import { readApiEnv } from "../env.js";
import { parseJson } from "../middleware/validation.js";

export interface PersonaRouteDependencies {
  personaRepository: PersonaRepository;
  now: () => string;
  ensureReady?: () => Promise<void>;
}

export interface PersonaRouteOptions {
  persona?: PersonaRouteDependencies;
}

export function createDefaultPersonaDependencies(): PersonaRouteDependencies {
  const database = getDb(readApiEnv().databaseUrl);
  let ready: Promise<void> | undefined;
  return {
    personaRepository: createPostgresPersonaRepository(database),
    now: () => new Date().toISOString(),
    ensureReady: () => {
      ready ??= runCoreMigrations(database);
      return ready;
    }
  };
}

export function mountPersonaRoutes(app: Hono, options: PersonaRouteOptions = {}): void {
  const dependencies = options.persona ?? createDefaultPersonaDependencies();

  app.get("/api/workspaces/:workspaceId/persona-commits", async (c) => {
    await dependencies.ensureReady?.();
    const workspaceId = workspaceIdSchema.parse(c.req.param("workspaceId"));
    const commits = await dependencies.personaRepository.listCommits(workspaceId);
    return c.json(personaCommitAuditResponseSchema.parse({ data: { commits } }));
  });

  app.post("/api/workspaces/:workspaceId/persona-commits/build", async (c) => {
    const parsed = await parseJson(c, personaCommitBuildRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    await dependencies.ensureReady?.();
    const workspaceId = workspaceIdSchema.parse(c.req.param("workspaceId"));
    const currentHead = await dependencies.personaRepository.getHead(workspaceId);
    const parentCommit = currentHead?.activeCommitId
      ? await dependencies.personaRepository.getCommit(workspaceId, currentHead.activeCommitId)
      : null;
    if (currentHead?.activeCommitId && !parentCommit) {
      return commitError(c, "invalid_reference", "Active PersonaHead points to a missing commit.", 409);
    }
    if (parsed.data.parentCommit && parsed.data.parentCommit.id !== (parentCommit?.id ?? undefined)) {
      return commitError(c, "head_conflict", "Request parent commit does not match the active PersonaHead.", 409);
    }

    const result = createPersonaCommit({
      workspaceId,
      ...(parentCommit ? { parentCommit: { id: parentCommit.id, commitNumber: parentCommit.commitNumber } } : {}),
      currentHead: currentHead ?? {
        workspaceId,
        updatedAt: parsed.data.createdAt ?? dependencies.now()
      },
      trigger: parsed.data.trigger,
      sourceManifest: parsed.data.sourceManifest,
      pipelineManifest: parsed.data.pipelineManifest,
      snapshotSeeds: parsed.data.snapshotSeeds,
      createdAt: parsed.data.createdAt ?? dependencies.now()
    });

    if (!result.ok) {
      return commitError(c, "commit_failed", result.error.message, 400);
    }

    const saved = await dependencies.personaRepository.saveCommitAtomic({
      commit: result.commit,
      snapshots: result.snapshots,
      documents: result.snapshots.map((snapshot) =>
        assemblePersonaDocument({ commit: result.commit, snapshot, generatedAt: result.commit.createdAt })
      ),
      expectedParentCommitId: parentCommit?.id ?? null
    });

    return c.json(
      personaCommitBuildResponseSchema.parse({
        data: {
          commit: saved.commit,
          snapshots: saved.snapshots,
          head: saved.head,
          documents: saved.documents
        }
      })
    );
  });

  app.post("/api/workspaces/:workspaceId/persona-documents/build", async (c) => {
    const parsed = await parseJson(c, personaDocumentBuildRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    await dependencies.ensureReady?.();
    const workspaceId = workspaceIdSchema.parse(c.req.param("workspaceId"));
    const selector =
      "personId" in parsed.data
        ? {
            personId: parsed.data.personId,
            personaCommitId: parsed.data.personaCommitId
          }
        : {
            personId: parsed.data.snapshot.personId,
            personaCommitId: parsed.data.commit.id
          };
    const headResolved = !selector.personaCommitId;
    const head = headResolved ? await dependencies.personaRepository.getHead(workspaceId) : null;
    const commitId = selector.personaCommitId ?? head?.activeCommitId;
    if (!commitId) {
      return commitError(c, "persona_head_not_found", "No active PersonaHead exists for this workspace.", 404);
    }
    const [commit, personaDocument] = await Promise.all([
      dependencies.personaRepository.getCommit(workspaceId, commitId),
      dependencies.personaRepository.getDocument(workspaceId, selector.personId, commitId)
    ]);
    if (!commit) {
      return commitError(c, "invalid_reference", "Requested persona commit was not found.", 404);
    }
    if (!personaDocument) {
      return commitError(c, "persona_document_not_found", "Requested PersonaDocument was not found.", 404);
    }

    return c.json(personaDocumentBuildResponseSchema.parse({ data: { personaDocument, commit, headResolved } }));
  });

  app.post("/api/workspaces/:workspaceId/persona-commits/restore", async (c) => {
    const parsed = await parseJson(c, personaRestoreRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    await dependencies.ensureReady?.();
    const workspaceId = workspaceIdSchema.parse(c.req.param("workspaceId"));
    const currentHead = await dependencies.personaRepository.getHead(workspaceId);
    if (!currentHead?.activeCommitId) {
      return commitError(c, "persona_head_not_found", "No active PersonaHead exists for this workspace.", 404);
    }
    const currentCommit = await dependencies.personaRepository.getCommit(workspaceId, currentHead.activeCommitId);
    if (!currentCommit) {
      return commitError(c, "invalid_reference", "Active PersonaHead points to a missing commit.", 409);
    }
    const targetCommitId = "targetCommitId" in parsed.data ? parsed.data.targetCommitId : parsed.data.targetCommit.id;
    const restoreSeed = await dependencies.personaRepository.restoreCommitSeed(workspaceId, targetCommitId);
    const result = restorePersonaCommit({
      workspaceId,
      currentCommit,
      currentHead,
      targetCommit: restoreSeed.targetCommit,
      targetSnapshots: restoreSeed.targetSnapshots,
      restoredAt: parsed.data.restoredAt ?? dependencies.now()
    });

    if (!result.ok) {
      return commitError(c, "commit_failed", result.error.message, 400);
    }

    const saved = await dependencies.personaRepository.saveCommitAtomic({
      commit: result.commit,
      snapshots: result.snapshots,
      documents: result.snapshots.map((snapshot) =>
        assemblePersonaDocument({ commit: result.commit, snapshot, generatedAt: result.commit.createdAt })
      ),
      expectedParentCommitId: currentCommit.id
    });

    return c.json(
      personaRestoreResponseSchema.parse({
        data: {
          commit: saved.commit,
          snapshots: saved.snapshots,
          head: saved.head,
          documents: saved.documents
        }
      })
    );
  });
}

function commitError(c: Context, code: "commit_failed" | "head_conflict" | "invalid_reference" | "persona_head_not_found" | "persona_document_not_found", message: string, status: 400 | 404 | 409) {
  return c.json(
    apiErrorResponseSchema.parse({
      error: {
        code,
        message,
        recoverability: status === 409 ? "retry_later" : "revise_input",
        details: []
      }
    }),
    status
  );
}
