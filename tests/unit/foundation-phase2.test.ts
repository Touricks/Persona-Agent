import { describe, expect, it } from "vitest";

import {
  apiSuccessResponseSchema,
  jobPayloadSchemas,
  jobQueueNames,
  p0BoundaryResponseSchema,
  providerAvailabilityResultSchema,
  providerEnvSchema
} from "@persona-agent/contracts";
import { repositoryNames, workspaceTable } from "@persona-agent/db";
import { createApp } from "../../apps/api/src/app.js";
import { listRegisteredQueues } from "../../apps/worker/src/queues.js";
import { createV8TestWorkspace } from "../helpers/v8.js";

describe("Phase 2 foundation", () => {
  it("validates provider env and provider availability results", () => {
    expect(
      providerEnvSchema.parse({
        TEXT_BASE_URL: "https://ark.cn-beijing.volces.com/api/v3",
        TEXT_ENDPOINT_ID: "ep_123",
        TEXT_API_KEY: "secret"
      })
    ).toMatchObject({
      TEXT_ENDPOINT_ID: "ep_123"
    });

    expect(
      providerAvailabilityResultSchema.parse({
        status: "provider-unavailable",
        reason: "missing-env",
        endpoint: "https://ark.cn-beijing.volces.com/api/v3",
        model: "ep_123",
        apiKey: "[redacted]",
        missing: ["TEXT_API_KEY"]
      })
    ).toMatchObject({
      status: "provider-unavailable"
    });
  });

  it("exposes API envelopes and P0 boundary responses", () => {
    expect(
      apiSuccessResponseSchema.parse({
        data: { ok: true },
        meta: { requestId: "req_phase2" }
      })
    ).toEqual({
      data: { ok: true },
      meta: { requestId: "req_phase2" }
    });

    expect(
      p0BoundaryResponseSchema.parse({
        status: "boundary",
        code: "p0_boundary",
        requestedFeature: "branch",
        message: "Branch and rebase are outside P0."
      })
    ).toMatchObject({
      requestedFeature: "branch"
    });
  });

  it("keeps worker queues aligned with public job payload schemas", () => {
    expect(Object.keys(jobPayloadSchemas)).toEqual([...jobQueueNames]);
    expect(listRegisteredQueues()).toEqual([...jobQueueNames]);

    expect(
      jobPayloadSchemas["import-normalization"].parse({
        workspaceId: "ws_phase2",
        sourceDocumentId: "src_phase2",
        importFormat: "jsonl",
        parserPolicyVersion: "parser-v1"
      })
    ).toMatchObject({
      parserPolicyVersion: "parser-v1"
    });
  });

  it("exposes DB workspace schema and repository names", () => {
    expect(workspaceTable[Symbol.for("drizzle:Name")]).toBe("workspaces");
    expect(repositoryNames).toContain("workspaceRepository");
  });

  it("mounts a v8 route registry through the API", async () => {
    const app = createApp();
    const response = await app.request("/api/v1/routes");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.routes).toContain("/api/workspaces");
  });

  it("creates v8 test workspace data through a public helper", () => {
    expect(createV8TestWorkspace()).toMatchObject({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test"
    });
  });
});
