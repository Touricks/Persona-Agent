import { describe, expect, it } from "vitest";

import type { EvidenceRef, EvidenceWindow } from "@persona-agent/contracts";
import { buildEvidenceWindowJobInput } from "../../apps/worker/src/jobs/evidence-window-build.js";
import { runObservationValidationJob } from "../../apps/worker/src/jobs/observation-validation.js";
import { runPersonEvidenceIndexingJob } from "../../apps/worker/src/jobs/person-evidence-indexing.js";
import { runWindowExtractionOrchestrationJob } from "../../apps/worker/src/jobs/window-extraction-orchestration.js";
import { runCrossWindowAggregationJob } from "../../apps/worker/src/jobs/cross-window-aggregation.js";
import { createCanonicalTimeline, speakerBinding } from "../helpers/evidence-worker.js";

const createdAt = "2026-06-27T00:00:00.000Z";

describe("evidence worker jobs", () => {
  it("runs the evidence pipeline slices through explicit dependencies", async () => {
    const timeline = createCanonicalTimeline();
    const windows = buildEvidenceWindowJobInput({
      payload: {
        workspaceId: "ws_test",
        sourceDocumentId: "src_test",
        analysisLensId: "lens_test",
        windowPolicyVersion: "window_policy_v1"
      },
      timeline,
      speakerBindings: [speakerBinding("说话人 1", "person_test")],
      policy: {
        version: "window_policy_v1",
        maxMessages: 3,
        overlapMessages: 1,
        maxTimeGapMinutes: 30
      },
      createdAt
    });

    expect(windows).toHaveLength(1);

    const extraction = await runWindowExtractionOrchestrationJob(
      {
        workspaceId: "ws_test",
        sourceDocumentId: "src_test",
        analysisLensId: "lens_test",
        windowIds: [windows[0]?.id ?? "win_missing"],
        targetPersonIds: ["person_test"],
        domains: ["core"]
      },
      {
        loadEvidenceWindows: async () => windows,
        loadTimelineMessages: async () => timeline,
        createProviderResponse: async () => ({
          responseId: "resp_test",
          requestId: "req_test",
          outputText:
            "{\"status\":\"ok\",\"valueObservations\":{\"core_motivation\":[{\"claim\":\"说话人要求证据闭环。\",\"evidence\":[{\"messageId\":\"msg_1\",\"quote\":\"证据闭环\"}]}]}}",
          rawResponse: { id: "resp_test" },
          requestBody: { model: "endpoint_test" },
          tokenCost: 12
        }),
        saveProviderTrace: async (trace) => trace,
        saveParsedOutput: async (output) => output,
        now: () => createdAt
      }
    );

    expect(extraction).toMatchObject({
      providerTraceIds: ["trace_req_test"],
      parsedOutputCount: 1
    });

    const validation = runObservationValidationJob({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      personId: "person_test",
      evidenceWindow: windows[0] as EvidenceWindow,
      timeline,
      candidate: {
        claim: "说话人要求证据闭环。",
        evidence: [{ messageId: "msg_1", quote: "证据闭环" }]
      },
      domain: "core",
      patternKey: { domain: "core", key: "core_motivation" },
      createdAt
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) {
      throw new Error("expected observation validation to pass");
    }

    const indexEntries = runPersonEvidenceIndexingJob({
      workspaceId: "ws_test",
      personId: "person_test",
      observationRecords: [validation.observationRecord],
      evidenceWindowsById: new Map([[windows[0]?.id ?? "win_missing", windows[0] as EvidenceWindow]]),
      evidenceRefsById: evidenceMap(validation.evidenceRefs),
      bindingStatus: "confirmed",
      createdAt
    });

    expect(indexEntries).toHaveLength(1);

    const aggregation = runCrossWindowAggregationJob({
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_test",
      domain: "core",
      observationRecords: [validation.observationRecord],
      evidenceRefsById: evidenceMap(validation.evidenceRefs),
      generatedAt: createdAt
    });

    expect(aggregation).toMatchObject({
      domain: "core",
      coreProfile: {
        valueSystem: {
          core_motivation: [expect.objectContaining({ lifecycle: "needs_more_evidence" })]
        }
      }
    });
  });
});

function evidenceMap(evidenceRefs: EvidenceRef[]): Map<string, EvidenceRef> {
  return new Map(evidenceRefs.map((ref) => [ref.id, ref]));
}
