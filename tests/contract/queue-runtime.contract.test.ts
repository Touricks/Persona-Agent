import { describe, expect, it } from "vitest";

import {
  createDeterministicJobId,
  jobPayloadSchemas,
  jobQueueNames,
  queueDefinitions
} from "@persona-agent/contracts";

const expectedQueues = [
  "import-normalization",
  "outbox-publish",
  "evidence-window-build",
  "window-extraction-orchestration",
  "observation-validation",
  "person-evidence-indexing",
  "cross-window-aggregation",
  "persona-snapshot-build",
  "persona-document-build",
  "persona-answer",
  "evaluation"
] as const;

const validPayloads = {
  "import-normalization": {
    workspaceId: "ws_queue",
    sourceDocumentId: "src_queue",
    importFormat: "feishu_txt",
    parserPolicyVersion: "parser-v1"
  },
  "outbox-publish": {
    workspaceId: "ws_queue",
    outboxId: "outbox_src_queue_import_normalization_v1",
    publisherPolicyVersion: "publisher-v1"
  },
  "evidence-window-build": {
    workspaceId: "ws_queue",
    sourceDocumentId: "src_queue",
    analysisLensId: "lens_queue",
    windowPolicyVersion: "window-v1"
  },
  "window-extraction-orchestration": {
    workspaceId: "ws_queue",
    sourceDocumentId: "src_queue",
    analysisLensId: "lens_queue",
    windowIds: ["win_queue"],
    targetPersonIds: ["person_queue"],
    domains: ["core"],
    schemaVersion: "provider-schema-v1",
    policyVersion: "extraction-v1",
    correlationId: "req_queue"
  },
  "observation-validation": {
    workspaceId: "ws_queue",
    providerTraceId: "trace_queue",
    windowId: "win_queue",
    personId: "person_queue",
    domain: "core",
    schemaVersion: "provider-schema-v1",
    policyVersion: "validation-v1",
    correlationId: "req_queue"
  },
  "person-evidence-indexing": {
    workspaceId: "ws_queue",
    observationRecordIds: ["obs_queue"]
  },
  "cross-window-aggregation": {
    workspaceId: "ws_queue",
    personId: "person_queue",
    domain: "core",
    policyVersion: "aggregation-v1"
  },
  "persona-snapshot-build": {
    workspaceId: "ws_queue",
    parentCommitId: "commit_parent",
    trigger: "source_merge",
    affectedPersonIds: ["person_queue"]
  },
  "persona-document-build": {
    workspaceId: "ws_queue",
    personId: "person_queue",
    personaCommitId: "commit_queue"
  },
  "persona-answer": {
    workspaceId: "ws_queue",
    personId: "person_queue",
    personaCommitId: "commit_queue",
    questionHash: "sha256-question",
    answerPolicyVersion: "answer-v1"
  },
  evaluation: {
    workspaceId: "ws_queue",
    fixtureSetId: "fixtures-v1",
    gateName: "queue-runtime"
  }
} satisfies Record<(typeof expectedQueues)[number], unknown>;

describe("queue runtime contracts", () => {
  it("declares the complete v8 queue registry in contract order", () => {
    expect(jobQueueNames).toEqual(expectedQueues);
    expect(Object.keys(jobPayloadSchemas)).toEqual(expectedQueues);
    expect(queueDefinitions.map((definition) => definition.queueName)).toEqual(expectedQueues);
  });

  it("parses valid payloads and rejects unknown producer fields", () => {
    for (const queueName of expectedQueues) {
      const schema = jobPayloadSchemas[queueName];
      const payload = validPayloads[queueName];

      expect(schema.safeParse(payload).success, queueName).toBe(true);
      expect(schema.safeParse({ ...payload, unexpected: true }).success, queueName).toBe(false);
    }
  });

  it("creates a deterministic job id for every queue payload", () => {
    for (const queueName of expectedQueues) {
      const jobId = createDeterministicJobId(queueName, validPayloads[queueName]);
      expect(jobId).toBe(createDeterministicJobId(queueName, validPayloads[queueName]));
      expect(jobId).toMatch(/^[a-z]+[-:]/);
      expect(jobId).not.toContain(" ");
    }
  });
});
