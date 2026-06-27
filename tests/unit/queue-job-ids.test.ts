import { describe, expect, it } from "vitest";

import { createDeterministicJobId } from "@persona-agent/contracts";

describe("queue deterministic job ids", () => {
  it("keeps source import job ids stable and policy-versioned", () => {
    const payload = {
      workspaceId: "ws_jobs",
      sourceDocumentId: "src_jobs",
      importFormat: "jsonl" as const,
      parserPolicyVersion: "parser-v1"
    };

    expect(createDeterministicJobId("import-normalization", payload)).toBe("import:src_jobs:parser-v1");
  });

  it("separates outbox publisher ids from target job ids", () => {
    expect(
      createDeterministicJobId("outbox-publish", {
        workspaceId: "ws_jobs",
        outboxId: "outbox_src_jobs_import_normalization_v1",
        publisherPolicyVersion: "publisher-v1"
      })
    ).toBe("outbox:outbox_src_jobs_import_normalization_v1");
  });

  it("hashes provider extraction payload content deterministically", () => {
    const payload = {
      workspaceId: "ws_jobs",
      sourceDocumentId: "src_jobs",
      analysisLensId: "lens_jobs",
      windowIds: ["win_a", "win_b"],
      targetPersonIds: ["person_a"],
      domains: ["core" as const],
      schemaVersion: "provider-schema-v1",
      policyVersion: "extraction-v1",
      correlationId: "req_jobs"
    };

    const jobId = createDeterministicJobId("window-extraction-orchestration", payload);
    expect(jobId).toBe(createDeterministicJobId("window-extraction-orchestration", { ...payload }));
    expect(jobId).toMatch(/^extract:src_jobs:lens_jobs:[a-f0-9]{16}$/);
  });

  it("pins observation validation to provider trace identity", () => {
    expect(
      createDeterministicJobId("observation-validation", {
        workspaceId: "ws_jobs",
        providerTraceId: "trace_jobs",
        windowId: "win_jobs",
        personId: "person_jobs",
        domain: "core",
        schemaVersion: "provider-schema-v1",
        policyVersion: "validation-v1",
        correlationId: "req_jobs"
      })
    ).toBe("validate:trace_jobs");
  });
});
