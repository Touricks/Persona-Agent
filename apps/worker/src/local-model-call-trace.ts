// Local JSONL debug trace writer for external model calls.
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface LocalModelCallTraceConfig {
  enabled: boolean;
  traceFilePath?: string;
}

export interface LocalModelCallTraceEntry {
  completedAt: string;
  durationMs: number;
  endpointPath: string;
  error?: {
    message: string;
    name: string;
  };
  httpStatus?: number;
  inputSchemaId?: string;
  jsonSchemaId?: string;
  modelRef: string;
  policyVersion?: string;
  promptTemplateId?: string;
  providerResponseId?: string | null;
  providerStatus?: string;
  providerSurfaceId?: string;
  request: unknown;
  response?: unknown;
  status: "succeeded" | "failed";
  traceKind: "external_model_call";
}

export class LocalModelCallTraceConfigError extends Error {
  // Creates a local trace configuration error without exposing secret values.
  constructor(message: string) {
    super(message);
    this.name = "LocalModelCallTraceConfigError";
  }
}

// Loads optional local JSONL trace configuration from environment variables.
export function loadLocalModelCallTraceConfig(
  env: Record<string, string | undefined> = process.env
): LocalModelCallTraceConfig {
  if (!parseEnabledFlag(env.PERSONA_LOCAL_TRACE_ENABLED)) {
    return { enabled: false };
  }

  const workspaceDir = env.PERSONA_LOCAL_WORKSPACE_DIR?.trim();
  if (workspaceDir === undefined || workspaceDir.length === 0) {
    throw new LocalModelCallTraceConfigError(
      "PERSONA_LOCAL_TRACE_ENABLED requires PERSONA_LOCAL_WORKSPACE_DIR for local JSONL trace output."
    );
  }

  return {
    enabled: true,
    traceFilePath: join(workspaceDir, ".persona", "traces", "model-calls.jsonl")
  };
}

// Appends one sanitized external model call entry to the configured JSONL file.
export async function appendLocalModelCallTrace(
  config: LocalModelCallTraceConfig,
  entry: LocalModelCallTraceEntry
): Promise<void> {
  if (!config.enabled || config.traceFilePath === undefined) {
    return;
  }

  await mkdir(dirname(config.traceFilePath), { recursive: true });
  await appendFile(config.traceFilePath, `${JSON.stringify(redactSecrets(entry))}\n`, "utf8");
}

// Parses boolean-like environment flags.
function parseEnabledFlag(value: string | undefined): boolean {
  if (value === undefined) {
    return false;
  }

  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

// Redacts secret-looking fields recursively before file output.
function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item));
  }
  if (value === null || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, rawValue]) => [
      key,
      isSecretKey(key) ? "[REDACTED]" : redactSecrets(rawValue)
    ])
  );
}

// Detects known credential/header fields that must not be persisted locally.
function isSecretKey(key: string): boolean {
  return /authorization|api[_-]?key|token|secret|password|bearer/iu.test(key);
}
