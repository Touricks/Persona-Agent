import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  buildWindowExtractionRequest,
  createResponsesProviderClient
} from "@persona-agent/ai";
import { sourceImportResponseSchema, type AnalysisLens, type CanonicalTimelineMessage, type EvidenceWindow } from "@persona-agent/contracts";
import { createDatabase, createPostgresImportRepository, runCoreMigrations, type DatabaseRuntime } from "@persona-agent/db";
import { createLocalTraceWriter, readLocalTraceConfig } from "@persona-agent/local-trace";
import { getWindowExtractionSurface } from "@persona-agent/provider-surface";
import { createApp } from "../../apps/api/src/app.js";
import { readApiEnv } from "../../apps/api/src/env.js";
import { v8FixturePaths } from "../helpers/v8.js";

const testRoots: string[] = [];

describe("local trace runtime integration", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("writes dialogue snapshots from the real source import route", async () => {
    const workspaceDirectory = await makeTmpWorkspace("runtime-import");
    const writer = await createLocalTraceWriter(
      readLocalTraceConfig({
        PERSONA_LOCAL_TRACE_ENABLED: "true",
        PERSONA_LOCAL_WORKSPACE_DIR: workspaceDirectory
      })
    );

    await withDatabase(async (database) => {
      const importRepository = createPostgresImportRepository(database);
      const app = createApp({
        sourceImport: {
          importRepository,
          now: () => "2026-06-27T06:30:12.123Z",
          localTraceWriter: writer
        }
      });

      const response = await app.request("/api/workspaces/ws_local-trace-import/sources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          importFormat: "jsonl",
          filename: "canonical-input.accepted.jsonl",
          rawText: readFileSync(v8FixturePaths.acceptedJsonl, "utf8")
        })
      });
      expect(response.status).toBe(200);
      const parsed = sourceImportResponseSchema.parse(await response.json());

      const dialogueRoot = resolve(workspaceDirectory, ".persona/dialogue");
      const snapshotDir = resolve(dialogueRoot, `20260627T063012123Z-${parsed.data.sourceDocument.id}`);
      expect(existsSync(resolve(snapshotDir, "manifest.json"))).toBe(true);
      expect(existsSync(resolve(snapshotDir, "source.json"))).toBe(true);
      expect(existsSync(resolve(snapshotDir, "canonical-messages.jsonl"))).toBe(true);
      const manifest = JSON.parse(readFileSync(resolve(snapshotDir, "manifest.json"), "utf8"));
      expect(manifest).toMatchObject({
        workspaceId: "ws_local-trace-import",
        sourceDocumentId: parsed.data.sourceDocument.id,
        importFormat: "jsonl",
        status: "normalized",
        messageCount: parsed.data.timelineMessages.length
      });
    });
  });

  it("does not create local trace directories when disabled", async () => {
    const workspaceDirectory = await makeTmpWorkspace("runtime-disabled");
    const writer = await createLocalTraceWriter(
      readLocalTraceConfig({
        PERSONA_LOCAL_TRACE_ENABLED: "false",
        PERSONA_LOCAL_WORKSPACE_DIR: workspaceDirectory
      })
    );

    await writer.writeModelCall({
      timestamp: "2026-06-27T06:30:12.123Z",
      traceId: "trace_disabled",
      operation: "window_extraction",
      provider: "responses_api",
      model: "configured_endpoint",
      status: "succeeded",
      input: {},
      output: {}
    });
    await writer.writeDialogueSnapshot({
      timestamp: "2026-06-27T06:30:12.123Z",
      workspaceId: "ws_disabled",
      importFormat: "jsonl",
      parser: "parser-v1",
      status: "normalized",
      source: {},
      canonicalMessages: []
    });

    expect(existsSync(resolve(workspaceDirectory, ".persona"))).toBe(false);
  });

  it.runIf(process.env.RUN_REAL_PROVIDER_TRACE_TEST === "true")(
    "writes a model-call trace for a real Responses API provider call",
    async () => {
      const env = readApiEnv();
      expect(env.textBaseUrl).toBeTruthy();
      expect(env.textEndpointId).toBeTruthy();
      expect(env.textApiKey).toBeTruthy();
      const workspaceDirectory = await makeTmpWorkspace("runtime-real-provider");
      const writer = await createLocalTraceWriter(
        readLocalTraceConfig({
          PERSONA_LOCAL_TRACE_ENABLED: "true",
          PERSONA_LOCAL_WORKSPACE_DIR: workspaceDirectory,
          PERSONA_LOCAL_TRACE_CAPTURE: "full"
        })
      );
      const surface = getWindowExtractionSurface("core");
      const request = buildWindowExtractionRequest({
        domain: "core",
        schemaName: surface.schemaName,
        evidenceWindow: evidenceWindow(),
        timelineMessages: [timelineMessage()],
        analysisLens: analysisLens(),
        targetPersonId: "person_real-provider",
        schemaVersion: surface.schemaVersion,
        policyVersion: surface.policyVersion,
        correlationId: "req_local_trace_real"
      });
      const client = createResponsesProviderClient({
        baseUrl: env.textBaseUrl ?? "",
        endpointId: env.textEndpointId ?? "",
        apiKey: env.textApiKey ?? "",
        timeoutMs: 60_000
      });

      const result = await client.createJsonResponse(request);
      await writer.writeModelCall({
        timestamp: "2026-06-27T06:30:12.123Z",
        traceId: `trace_${result.requestId}`,
        workspaceId: "ws_local-trace-real-provider",
        operation: "window_extraction",
        providerSurfaceId: surface.id,
        promptTemplateId: surface.promptTemplateId,
        jsonSchemaId: surface.jsonSchemaId,
        schemaName: surface.schemaName,
        policyVersion: surface.policyVersion,
        provider: "responses_api",
        model: env.textEndpointId ?? "configured_endpoint",
        requestId: result.requestId,
        providerResponseId: result.responseId,
        ...(typeof result.latencyMs === "number" ? { latencyMs: result.latencyMs } : {}),
        ...(typeof result.tokenCost === "number" ? { tokenUsage: { totalTokens: result.tokenCost } } : {}),
        status: "succeeded",
        input: result.requestBody,
        output: result.rawResponse
      });
      await writer.flush?.();

      const traceFile = resolve(workspaceDirectory, ".persona/trace/model-calls.jsonl");
      const record = JSON.parse(readFileSync(traceFile, "utf8").trim());
      expect(record).toMatchObject({
        operation: "window_extraction",
        providerSurfaceId: "window_extraction.core",
        promptTemplateId: "window_extraction_core_v1",
        jsonSchemaId: "core_window_output_v1",
        schemaName: "core_window_output_v1",
        provider: "responses_api",
        status: "succeeded"
      });
      expect(JSON.stringify(record)).not.toContain(env.textApiKey);
    },
    90_000
  );
});

async function withDatabase<T>(fn: (database: DatabaseRuntime) => Promise<T>): Promise<T> {
  const database = createDatabase({
    connectionString: process.env.DATABASE_URL ?? "postgres://persona_agent:persona_agent@localhost:5433/persona_agent"
  });
  try {
    await runCoreMigrations(database);
    return await fn(database);
  } finally {
    await database.close();
  }
}

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}

function evidenceWindow(): EvidenceWindow {
  return {
    id: "win_real-provider",
    workspaceId: "ws_local-trace-real-provider",
    sourceDocumentId: "src_real-provider",
    messageIds: ["msg_real-provider"],
    policyVersion: "window_policy_v1",
    participantPersonIds: ["person_real-provider"],
    unresolvedSpeakerLabels: [],
    startTimestamp: "2026-06-27T06:00:00.000Z",
    endTimestamp: "2026-06-27T06:01:00.000Z",
    buildReason: "turn_window",
    createdAt: "2026-06-27T06:30:00.000Z"
  };
}

function timelineMessage(): CanonicalTimelineMessage {
  return {
    id: "msg_real-provider",
    sourceDocumentId: "src_real-provider",
    sourceMessageId: "source_msg_real-provider",
    orderIndex: 0,
    timestamp: "2026-06-27T06:00:00.000Z",
    sourceSpeakerLabel: "speaker 1",
    text: "我在做系统调试时，希望每一步都有真实证据和清晰记录。",
    replyTo: [],
    sourceSpan: { start: 0, end: 24 },
    messageType: "text"
  };
}

function analysisLens(): AnalysisLens {
  return {
    id: "lens_real-provider",
    workspaceId: "ws_local-trace-real-provider",
    name: "Debug Lens",
    purpose: "learn_self",
    perspectivePersonId: "person_real-provider",
    targetPersonIds: ["person_real-provider"],
    contextPersonIds: [],
    createdAt: "2026-06-27T06:00:00.000Z"
  };
}
