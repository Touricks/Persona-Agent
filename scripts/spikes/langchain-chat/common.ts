import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type RuntimeEnv = Record<string, string | undefined>;

export type ProviderConfig = {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
};

export type ResponseItemSummary = {
  type: string;
  name?: string;
  status?: string;
  callId?: string;
  argumentsPreview?: string;
};

const SECRET_KEYS = ["TEXT_API_KEY", "Authorization", "authorization", "apiKey", "api_key"];

export const fakeToolNames = [
  "profile_read_workspace_roles_v1",
  "profile_read_role_block_v1",
  "profile_read_relationship_block_v1",
  "profile_read_topic_block_v1",
  "persona_chat_history_read_v1",
  "persona_reply_signals_emit_v1"
] as const;

export function loadRuntimeEnv(cwd = process.cwd()): RuntimeEnv {
  const env: RuntimeEnv = { ...process.env };
  const envPath = join(cwd, ".env.local");

  if (!existsSync(envPath)) {
    return env;
  }

  for (const [key, value] of Object.entries(parseEnvFile(envPath))) {
    if (env[key] === undefined) {
      env[key] = value;
    }
  }
  return env;
}

export function loadProviderConfig(cwd = process.cwd()): ProviderConfig {
  const env = loadRuntimeEnv(cwd);
  const baseUrl = requiredEnv(env, "TEXT_BASE_URL").replace(/\/responses\/?$/u, "").replace(/\/$/u, "");
  return {
    baseUrl,
    endpointId: requiredEnv(env, "TEXT_ENDPOINT_ID"),
    apiKey: requiredEnv(env, "TEXT_API_KEY")
  };
}

export function summarizeResponseItems(output: unknown): ResponseItemSummary[] {
  if (!Array.isArray(output)) {
    return [];
  }

  return output.map((item) => {
    const record = asRecord(item);
    const type = typeof record.type === "string" ? record.type : "unknown";
    const name = stringValue(record.name);
    const status = stringValue(record.status);
    const callId = stringValue(record.call_id) ?? stringValue(record.callId) ?? stringValue(record.id);
    const summary: ResponseItemSummary = { type };
    const args = record.arguments ?? record.args;
    const argumentsPreview = args === undefined ? undefined : previewText(typeof args === "string" ? args : JSON.stringify(args));
    if (name !== undefined) {
      summary.name = name;
    }
    if (status !== undefined) {
      summary.status = status;
    }
    if (callId !== undefined) {
      summary.callId = callId;
    }
    if (argumentsPreview !== undefined) {
      summary.argumentsPreview = argumentsPreview;
    }
    return summary;
  });
}

export function hasFunctionCallOutput(output: unknown): boolean {
  return summarizeResponseItems(output).some((item) => item.type === "function_call");
}

export function previewText(value: string, maxLength = 240): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}...`;
}

export function redactedJson(value: unknown): string {
  return JSON.stringify(redactSecrets(value), null, 2);
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

export function stringValue(value: unknown, fallback?: string): string | undefined {
  return typeof value === "string" ? value : fallback;
}

function requiredEnv(env: RuntimeEnv, key: string): string {
  const value = env[key];
  if (value === undefined || value.trim().length === 0) {
    throw new Error(`${key} is required for this provider spike.`);
  }
  return value;
}

function parseEnvFile(path: string): RuntimeEnv {
  const parsed: RuntimeEnv = {};

  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) {
      continue;
    }
    const separator = line.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim().replace(/^(['"])(.*)\1$/u, "$2");
    parsed[key] = value;
  }
  return parsed;
}

function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item));
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }

  const redacted: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    redacted[key] = SECRET_KEYS.some((secretKey) => key.toLowerCase().includes(secretKey.toLowerCase()))
      ? "[REDACTED]"
      : redactSecrets(item);
  }
  return redacted;
}
