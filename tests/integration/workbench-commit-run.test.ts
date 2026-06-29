import { describe, expect, it } from "vitest";

import { apiErrorResponseSchema } from "@persona-agent/contracts";
import { createApp } from "../../apps/api/src/app.js";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

describe("Workbench commit-run integration", () => {
  it("rejects manual DTO fragments before commit-run orchestration", async () => {
    const app = createApp();
    const response = await app.request("/api/workspaces/ws_workbench-run/workbench/personas/person_workbench-run/commit-runs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        snapshotSeeds: [],
        pipelineManifest: {},
        quote: "manual quote"
      })
    });

    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("invalid_request");
  });

  it("returns a data-backed boundary response instead of creating a mock commit", async () => {
    const workspaceId = "ws_workbench-run-boundary";
    await withMigratedDatabase(async (database) => clearPersonaCommitRows(database, workspaceId));
    const app = createApp();
    const response = await app.request(`/api/workspaces/${workspaceId}/workbench/personas/person_workbench-run/commit-runs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sourceDocumentId: "src_workbench-run",
        analysisLensId: "lens_workbench-run",
        trigger: "source_merge"
      })
    });

    expect(response.status).toBe(409);
    const error = apiErrorResponseSchema.parse(await response.json()).error;
    expect(error.code).toBe("boundary_violation");
    expect(error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "source_import_missing"
        })
      ])
    );
  });
});
