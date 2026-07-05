// Provider transport configuration loaded from TEXT_* environment variables.
import { ArkResponsesClientError } from "./errors";

export interface ArkResponsesClientConfig {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
  timeoutMs?: number;
}

export type TextProviderConfig = ArkResponsesClientConfig;

// Loads provider config from an environment object without exposing secret values.
export function loadTextProviderConfig(env: Record<string, string | undefined> = process.env): TextProviderConfig {
  const baseUrl = env.TEXT_BASE_URL === undefined ? undefined : normalizeResponsesBaseUrl(env.TEXT_BASE_URL);
  const endpointId = env.TEXT_ENDPOINT_ID;
  const apiKey = env.TEXT_API_KEY;
  const timeoutMs = parseOptionalPositiveInteger(env.TEXT_TIMEOUT_MS);
  const missing = [
    ["TEXT_BASE_URL", baseUrl],
    ["TEXT_ENDPOINT_ID", endpointId],
    ["TEXT_API_KEY", apiKey]
  ]
    .filter(([, value]) => value === undefined || value === "")
    .map(([key]) => key);

  if (missing.length > 0 || baseUrl === undefined || endpointId === undefined || apiKey === undefined) {
    throw new ArkResponsesClientError(`Missing provider config: ${missing.join(", ")}.`, { retryable: false });
  }

  return {
    baseUrl,
    endpointId,
    apiKey,
    ...(timeoutMs === undefined ? {} : { timeoutMs })
  };
}

// Normalizes docs/reference TEXT_BASE_URL values before appending /responses.
export function normalizeResponsesBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/responses\/?$/u, "").replace(/\/$/u, "");
}

// Parses optional positive integer environment values.
function parseOptionalPositiveInteger(value: string | undefined): number | undefined {
  if (value === undefined || value.trim().length === 0) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}
