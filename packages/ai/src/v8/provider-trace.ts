import type {
  ProviderFailureState,
  ProviderTraceAuditStatus,
  ProviderTraceParseStatus,
  ProviderTraceRuntimeStatus
} from "@persona-agent/contracts";

export type ProviderTraceValidationStatus = "candidate" | "schema_valid" | "schema_invalid" | "validation_failed";
export type ProviderTraceMigrationDisposition =
  | "stay_repo_owned"
  | "mirror_for_experimentation"
  | "promote_candidate"
  | "reject";

export interface ProviderTracePromptPromotionMetadata {
  providerSurfaceId: string;
  promptTemplateId: string;
  jsonSchemaId: string;
  schemaVersion: string;
  policyVersion: string;
  runtimeParserRef: string;
  migrationDisposition: ProviderTraceMigrationDisposition;
  promotionId?: string;
  externalImmutableReference?: string;
  localArtifactReference?: string;
}

export interface BuildProviderTraceRecordInput {
  workspaceId: string;
  providerTraceId: string;
  provider: string;
  model: string;
  requestId: string;
  providerResponseId?: string;
  domain: string;
  schemaVersion: string;
  policyVersion?: string;
  evidenceWindowId: string;
  requestBody: unknown;
  rawOutput: unknown;
  validationStatus: ProviderTraceValidationStatus;
  traceStatus?: ProviderTraceRuntimeStatus;
  parseStatus?: ProviderTraceParseStatus;
  rawOutputAuditStatus?: ProviderTraceAuditStatus;
  redactedError?: ProviderFailureState;
  retryCount?: number;
  tokenCost?: number;
  latencyMs?: number;
  promptPromotion?: ProviderTracePromptPromotionMetadata;
  createdAt: string;
}

export interface ProviderTraceRecord {
  id: string;
  workspaceId: string;
  provider: string;
  model: string;
  requestId: string;
  providerResponseId?: string;
  domain: string;
  schemaVersion: string;
  policyVersion?: string;
  evidenceWindowId: string;
  requestBody: unknown;
  rawOutput: unknown;
  validationStatus: ProviderTraceValidationStatus;
  traceStatus: ProviderTraceRuntimeStatus;
  parseStatus: ProviderTraceParseStatus;
  rawOutputAuditStatus: ProviderTraceAuditStatus;
  redactedError?: ProviderFailureState;
  retryCount: number;
  tokenCost?: number;
  latencyMs?: number;
  promptPromotion?: ProviderTracePromptPromotionMetadata;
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
    ...(input.providerResponseId ? { providerResponseId: input.providerResponseId } : {}),
    domain: input.domain,
    schemaVersion: input.schemaVersion,
    ...(input.policyVersion ? { policyVersion: input.policyVersion } : {}),
    evidenceWindowId: input.evidenceWindowId,
    requestBody: redactSensitiveValues(input.requestBody),
    rawOutput: input.rawOutput,
    validationStatus: input.validationStatus,
    traceStatus: input.traceStatus ?? (input.validationStatus === "schema_valid" ? "parsed" : "rejected"),
    parseStatus: input.parseStatus ?? (input.validationStatus === "schema_valid" ? "schema_valid" : "parse_rejected"),
    rawOutputAuditStatus:
      input.rawOutputAuditStatus ?? (input.validationStatus === "schema_valid" ? "raw_stored" : "raw_rejected"),
    ...(input.redactedError ? { redactedError: redactSensitiveValues(input.redactedError) as ProviderFailureState } : {}),
    retryCount: input.retryCount ?? 0,
    ...(typeof input.tokenCost === "number" ? { tokenCost: input.tokenCost } : {}),
    ...(typeof input.latencyMs === "number" ? { latencyMs: input.latencyMs } : {}),
    ...(input.promptPromotion
      ? { promptPromotion: redactSensitiveValues(input.promptPromotion) as ProviderTracePromptPromotionMetadata }
      : {}),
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
