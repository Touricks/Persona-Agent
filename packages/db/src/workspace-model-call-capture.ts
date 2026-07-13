// Shared S2 capture boundary. API and worker runtimes both feed the same storage facade rather than
// importing one application's internals or allowing their redaction/mapping behavior to drift.
import { randomUUID } from "node:crypto";
import type {
  WorkspaceModelCallMetadata,
  WorkspaceModelCallOrigin,
  WorkspaceModelCallParameters,
  WorkspaceModelCallRecord,
  WorkspaceModelCallTokenUsage
} from "@persona-memory/contracts";
import { createModelCallRedactor } from "./model-call-redaction";
import type { WorkspaceModelCallRepository } from "./workspace-model-call-repository";

export interface WorkspaceModelCallCaptureHandoffInput {
  workspaceId: string;
  origin: WorkspaceModelCallOrigin;
  attempt: number;
  promptIdentity: {
    providerSurfaceId: string;
    promptTemplateId: string;
    promptVersion: string;
    contentHash: string;
    experimentArm: string;
    promptContractId: string;
    supplyLayoutId: string;
    responseSchemaId: string;
    policyVersion: string;
  };
  transport: {
    endpointPath: string;
    modelRef: string;
    startedAt: string;
    completedAt: string;
    durationMs: number;
    status: "succeeded" | "failed";
    httpStatus?: number;
    providerStatus?: string;
    providerResponseId: string | null;
    requestBody: Record<string, unknown>;
    responseBody?: Record<string, unknown>;
    error?: { name: string; message: string };
  };
}

export interface WorkspaceModelCallCaptureCoordinator {
  handoff(input: WorkspaceModelCallCaptureHandoffInput): Promise<void>;
}

export interface CreateWorkspaceModelCallCaptureCoordinatorInput {
  repository: WorkspaceModelCallRepository;
  env?: Record<string, string | undefined>;
  newId?: () => string;
  onCaptureFailure?: (input: { code: "model_call_capture_enqueue_failed"; error: unknown }) => void;
}

// Builds an intentionally detached coordinator. Its caller attaches the rejection handler before
// returning the provider response, so Postgres capture failures cannot delay or fail the model call.
export function createWorkspaceModelCallCaptureCoordinator(
  input: CreateWorkspaceModelCallCaptureCoordinatorInput
): WorkspaceModelCallCaptureCoordinator {
  const redact = createModelCallRedactor(input.env);
  const newId = input.newId ?? (() => `wmc_${randomUUID()}`);

  return {
    handoff: async (handoff) => {
      try {
        const modelCallId = newId();
        const captured = buildWorkspaceModelCallCapture({ modelCallId, handoff, redact });
        await input.repository.capture(captured);
      } catch (error) {
        input.onCaptureFailure?.({ code: "model_call_capture_enqueue_failed", error });
        throw error;
      }
    }
  };
}

export function buildWorkspaceModelCallCapture(input: {
  modelCallId: string;
  handoff: WorkspaceModelCallCaptureHandoffInput;
  redact: (value: unknown) => unknown;
}): { metadata: WorkspaceModelCallMetadata; logicalRecord: WorkspaceModelCallRecord } {
  const { handoff } = input;
  // The provider request root is the model-parameter scope. Wrapping it gives the shared path-aware
  // redactor enough context to preserve only typed numeric max-output-token settings while treating
  // every other token-shaped request key as a credential by default.
  const redactedRequestEnvelope = input.redact({ parameters: handoff.transport.requestBody }) as {
    parameters: Record<string, unknown>;
  };
  const request = redactedRequestEnvelope.parameters;
  const response = handoff.transport.responseBody === undefined ? undefined : input.redact(handoff.transport.responseBody);
  const sanitizedError = handoff.transport.error === undefined ? undefined : input.redact(handoff.transport.error) as { name?: unknown; message?: unknown };
  const parameters = extractParameters(request);
  const tokenUsage = extractTokenUsage(response);
  const error = sanitizedError === undefined
    ? undefined
    : {
        ...(typeof sanitizedError.name === "string" ? { name: sanitizedError.name } : {}),
        message: typeof sanitizedError.message === "string" ? sanitizedError.message : "Provider call failed"
      };
  const metadata: WorkspaceModelCallMetadata = {
    modelCallId: input.modelCallId,
    workspaceId: handoff.workspaceId,
    origin: { ...handoff.origin },
    provider: "ark",
    modelRef: handoff.transport.modelRef,
    endpointPath: handoff.transport.endpointPath,
    providerSurfaceId: handoff.promptIdentity.providerSurfaceId,
    promptTemplateId: handoff.promptIdentity.promptTemplateId,
    promptVersion: handoff.promptIdentity.promptVersion,
    contentHash: handoff.promptIdentity.contentHash,
    experimentArm: handoff.promptIdentity.experimentArm,
    promptContractId: handoff.promptIdentity.promptContractId,
    supplyLayoutId: handoff.promptIdentity.supplyLayoutId,
    responseSchemaId: handoff.promptIdentity.responseSchemaId,
    policyVersion: handoff.promptIdentity.policyVersion,
    startedAt: handoff.transport.startedAt,
    completedAt: handoff.transport.completedAt,
    durationMs: handoff.transport.durationMs,
    status: handoff.transport.status,
    captureState: "payload_pending",
    parameters,
    ...(handoff.transport.httpStatus === undefined ? {} : { httpStatus: handoff.transport.httpStatus }),
    ...(handoff.transport.providerStatus === undefined ? {} : { providerStatus: handoff.transport.providerStatus }),
    ...(handoff.transport.providerResponseId === null ? {} : { providerResponseId: handoff.transport.providerResponseId }),
    ...(tokenUsage === undefined ? {} : { tokenUsage }),
    ...(error === undefined ? {} : { error })
  };
  const logicalRecord: WorkspaceModelCallRecord = {
    schemaVersion: "workspace-model-call-record.v1",
    modelCallId: metadata.modelCallId,
    workspaceId: metadata.workspaceId,
    origin: metadata.origin,
    provider: metadata.provider,
    modelRef: metadata.modelRef,
    endpointPath: metadata.endpointPath,
    providerSurfaceId: metadata.providerSurfaceId,
    promptTemplateId: metadata.promptTemplateId,
    promptVersion: metadata.promptVersion,
    contentHash: metadata.contentHash,
    experimentArm: metadata.experimentArm,
    promptContractId: metadata.promptContractId,
    supplyLayoutId: metadata.supplyLayoutId,
    responseSchemaId: metadata.responseSchemaId,
    policyVersion: metadata.policyVersion,
    startedAt: metadata.startedAt,
    completedAt: metadata.completedAt,
    durationMs: metadata.durationMs,
    status: metadata.status,
    ...(metadata.httpStatus === undefined ? {} : { httpStatus: metadata.httpStatus }),
    ...(metadata.providerStatus === undefined ? {} : { providerStatus: metadata.providerStatus }),
    ...(metadata.providerResponseId === undefined ? {} : { providerResponseId: metadata.providerResponseId }),
    ...(metadata.tokenUsage === undefined ? {} : { tokenUsage: metadata.tokenUsage }),
    parameters,
    capture: {
      state: "complete",
      completeRecordSha256: "pending-db-sha256",
      redactionVersion: "model-call-redaction.v1",
      recoveryCopy: { state: "pending" }
    },
    input: {
      ...(typeof request.instructions === "string" ? { instructions: request.instructions } : {}),
      messagesOrStructuredInput: request.input ?? request,
      ...(Array.isArray(request.tools) ? { tools: request.tools } : {}),
      parameters
    },
    ...(response === undefined ? {} : { output: { response } }),
    providerResult: {
      ...(metadata.providerResponseId === undefined ? {} : { responseId: metadata.providerResponseId }),
      ...(metadata.providerStatus === undefined ? {} : { finishReason: metadata.providerStatus }),
      ...(metadata.httpStatus === undefined ? {} : { httpStatus: metadata.httpStatus })
    },
    ...(error === undefined ? {} : { error })
  };

  return { metadata, logicalRecord };
}

function extractParameters(request: Record<string, unknown>): WorkspaceModelCallParameters {
  const reasoning = isRecord(request.reasoning) ? request.reasoning : undefined;
  const thinking = isRecord(request.thinking) ? request.thinking : undefined;
  return {
    ...(typeof reasoning?.effort === "string" ? { reasoningEffort: reasoning.effort } : {}),
    ...(typeof thinking?.type === "string" ? { thinkingType: thinking.type } : {}),
    ...(typeof request.max_output_tokens === "number" ? { maxOutputTokens: request.max_output_tokens } : {}),
    ...(typeof request.stream === "boolean" ? { stream: request.stream } : {})
  };
}

function extractTokenUsage(response: unknown): WorkspaceModelCallTokenUsage | undefined {
  if (!isRecord(response) || !isRecord(response.usage)) {
    return undefined;
  }
  const usage = response.usage;
  const inputDetails = isRecord(usage.input_tokens_details)
    ? usage.input_tokens_details
    : isRecord(usage.inputTokensDetails)
      ? usage.inputTokensDetails
      : undefined;
  const result: WorkspaceModelCallTokenUsage = {
    ...(typeof usage.input_tokens === "number" ? { inputTokens: usage.input_tokens } : {}),
    ...(typeof usage.inputTokens === "number" ? { inputTokens: usage.inputTokens } : {}),
    ...(typeof inputDetails?.cached_tokens === "number" ? { cachedInputTokens: inputDetails.cached_tokens } : {}),
    ...(typeof inputDetails?.cachedTokens === "number" ? { cachedInputTokens: inputDetails.cachedTokens } : {}),
    ...(typeof usage.output_tokens === "number" ? { outputTokens: usage.output_tokens } : {}),
    ...(typeof usage.outputTokens === "number" ? { outputTokens: usage.outputTokens } : {}),
    ...(typeof usage.reasoning_tokens === "number" ? { reasoningTokens: usage.reasoning_tokens } : {}),
    ...(typeof usage.reasoningTokens === "number" ? { reasoningTokens: usage.reasoningTokens } : {}),
    ...(typeof usage.total_tokens === "number" ? { totalTokens: usage.total_tokens } : {}),
    ...(typeof usage.totalTokens === "number" ? { totalTokens: usage.totalTokens } : {})
  };
  return Object.keys(result).length === 0 ? undefined : result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
