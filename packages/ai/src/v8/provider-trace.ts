export type ProviderTraceValidationStatus = "candidate" | "schema_valid" | "schema_invalid" | "validation_failed";

export interface BuildProviderTraceRecordInput {
  workspaceId: string;
  providerTraceId: string;
  provider: string;
  model: string;
  requestId: string;
  domain: string;
  schemaVersion: string;
  evidenceWindowId: string;
  requestBody: unknown;
  rawOutput: unknown;
  validationStatus: ProviderTraceValidationStatus;
  retryCount?: number;
  tokenCost?: number;
  createdAt: string;
}

export interface ProviderTraceRecord {
  id: string;
  workspaceId: string;
  provider: string;
  model: string;
  requestId: string;
  domain: string;
  schemaVersion: string;
  evidenceWindowId: string;
  requestBody: unknown;
  rawOutput: unknown;
  validationStatus: ProviderTraceValidationStatus;
  retryCount: number;
  tokenCost?: number;
  createdAt: string;
}

const sensitiveKeyPattern = /authorization|api[-_]?key|token|secret|password/i;

export function buildProviderTraceRecord(input: BuildProviderTraceRecordInput): ProviderTraceRecord {
  return {
    id: input.providerTraceId,
    workspaceId: input.workspaceId,
    provider: input.provider,
    model: input.model,
    requestId: input.requestId,
    domain: input.domain,
    schemaVersion: input.schemaVersion,
    evidenceWindowId: input.evidenceWindowId,
    requestBody: redactSensitiveValues(input.requestBody),
    rawOutput: input.rawOutput,
    validationStatus: input.validationStatus,
    retryCount: input.retryCount ?? 0,
    ...(typeof input.tokenCost === "number" ? { tokenCost: input.tokenCost } : {}),
    createdAt: input.createdAt
  };
}

export function redactSensitiveValues(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveValues(item));
  }
  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [
      key,
      sensitiveKeyPattern.test(key) ? "[redacted]" : redactSensitiveValues(nested)
    ])
  );
}
