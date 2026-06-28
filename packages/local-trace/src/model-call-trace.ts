import pino from "pino";

import type { LocalTraceConfiguration } from "./config.js";
import { writeDialogueSnapshot, type DialogueSnapshotInput, type DialogueSnapshotWriteResult } from "./dialogue-snapshot.js";
import { prepareLocalTraceWorkspace, type PreparedLocalTraceWorkspace } from "./paths.js";
import { redactSensitiveValues } from "./redaction.js";

export type ModelCallTraceStatus = "succeeded" | "failed" | "rejected";

export interface ModelCallTraceInput {
  timestamp: string;
  traceId: string;
  correlationId?: string;
  workspaceId?: string;
  operation: string;
  providerSurfaceId?: string;
  promptTemplateId?: string;
  jsonSchemaId?: string;
  schemaName?: string;
  policyVersion?: string;
  provider: string;
  model: string;
  requestId?: string;
  providerResponseId?: string;
  latencyMs?: number;
  tokenUsage?: {
    totalTokens?: number;
    inputTokens?: number;
    outputTokens?: number;
  };
  status: ModelCallTraceStatus;
  input?: unknown;
  output?: unknown;
  error?: unknown;
}

export interface LocalTraceWriter {
  writeModelCall(input: ModelCallTraceInput): Promise<void>;
  writeDialogueSnapshot(input: DialogueSnapshotInput): Promise<DialogueSnapshotWriteResult>;
  flush?(): Promise<void>;
  close?(): Promise<void>;
}

export async function createLocalTraceWriter(config: LocalTraceConfiguration): Promise<LocalTraceWriter> {
  const workspace = await prepareLocalTraceWorkspace(config);
  if (!workspace) {
    return createNoopLocalTraceWriter();
  }
  return new FilesystemLocalTraceWriter(config, workspace);
}

export function createNoopLocalTraceWriter(): LocalTraceWriter {
  return {
    async writeModelCall() {
      return undefined;
    },
    async writeDialogueSnapshot() {
      return {
        written: false,
        snapshotId: "",
        snapshotDir: "",
        manifestPath: ""
      };
    }
  };
}

class FilesystemLocalTraceWriter implements LocalTraceWriter {
  private readonly destination: FlushableDestinationStream;
  private readonly logger: pino.Logger;

  constructor(
    private readonly config: LocalTraceConfiguration,
    private readonly workspace: PreparedLocalTraceWorkspace
  ) {
    this.destination = pino.destination({ dest: workspace.modelCallsFile, sync: true, mkdir: true });
    this.logger = pino(
      {
        base: null,
        timestamp: false
      },
      this.destination
    );
  }

  async writeModelCall(input: ModelCallTraceInput): Promise<void> {
    const record = redactSensitiveValues(compactModelCallRecord(input, this.config)) as Record<string, unknown>;
    this.logger.info(record);
  }

  writeDialogueSnapshot(input: DialogueSnapshotInput): Promise<DialogueSnapshotWriteResult> {
    return writeDialogueSnapshot(this.workspace, input);
  }

  async flush(): Promise<void> {
    this.destination.flushSync?.();
  }

  async close(): Promise<void> {
    this.destination.end?.();
  }
}

interface FlushableDestinationStream extends pino.DestinationStream {
  flushSync?: () => void;
  end?: () => void;
}

function compactModelCallRecord(
  input: ModelCallTraceInput,
  config: LocalTraceConfiguration
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({
      timestamp: input.timestamp,
      traceId: input.traceId,
      correlationId: input.correlationId,
      workspaceId: input.workspaceId,
      operation: input.operation,
      providerSurfaceId: input.providerSurfaceId,
      promptTemplateId: input.promptTemplateId,
      jsonSchemaId: input.jsonSchemaId,
      schemaName: input.schemaName,
      policyVersion: input.policyVersion,
      provider: input.provider,
      model: input.model,
      requestId: input.requestId,
      providerResponseId: input.providerResponseId,
      latencyMs: input.latencyMs,
      tokenUsage: input.tokenUsage,
      status: input.status,
      input: config.captureModelInputOutput === "full" ? input.input : undefined,
      output: config.captureModelInputOutput === "full" ? input.output : undefined,
      error: input.error
    }).filter(([, value]) => value !== undefined)
  );
}
