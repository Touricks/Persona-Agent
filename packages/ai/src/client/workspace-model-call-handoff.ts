// Storage-free transport bridge for S2's future DB/outbox capture coordinator.
import type { ArkCallTraceEvent, ArkCallTraceHook, ArkPromptTraceIdentity } from "./trace";
import { getWorkspaceModelCallContext, type WorkspaceModelCallOrigin } from "./workspace-model-call-context";

export interface WorkspaceModelCallCaptureHandoff {
  workspaceId: string;
  origin: WorkspaceModelCallOrigin;
  attempt: number;
  promptIdentity: ArkPromptTraceIdentity;
  transport: ArkCallTraceEvent;
}

export interface WorkspaceModelCallCaptureCoordinator {
  handoff(input: WorkspaceModelCallCaptureHandoff): Promise<void>;
}

// System-scoped probes and calls outside a workspace context are hard exclusions. Handoff starts while
// ALS is active but is deliberately detached: a slow, unavailable, or rejecting coordinator must never
// delay or fail the already-terminal provider response.
export function createWorkspaceModelCallHandoffHook(coordinator?: WorkspaceModelCallCaptureCoordinator): ArkCallTraceHook {
  return (event: ArkCallTraceEvent): Promise<void> => {
    if (event.traceContext?.captureScope === "system") {
      return Promise.resolve();
    }
    const context = getWorkspaceModelCallContext();
    if (context === undefined || coordinator === undefined) {
      return Promise.resolve();
    }
    const promptIdentity = readPromptIdentity(event.traceContext);
    if (promptIdentity === undefined) {
      return Promise.resolve();
    }

    try {
      const attempt = context.nextAttempt();
      // Attach a rejection handler in the same turn that starts the work. Besides preserving provider
      // latency, this prevents a rejected detached handoff from becoming an unhandled rejection.
      void Promise.resolve(coordinator.handoff({
        workspaceId: context.workspaceId,
        origin: { ...context.origin, attempt },
        attempt,
        promptIdentity,
        transport: event
      })).catch(() => undefined);
    } catch {
      // A malformed coordinator may throw synchronously. S2 emits redacted capture-health diagnostics;
      // S1 must never fail the provider call.
    }

    return Promise.resolve();
  };
}

function readPromptIdentity(traceContext: Record<string, unknown> | undefined): ArkPromptTraceIdentity | undefined {
  if (traceContext === undefined) {
    return undefined;
  }
  const keys = [
    "providerSurfaceId",
    "promptTemplateId",
    "promptVersion",
    "contentHash",
    "experimentArm",
    "promptContractId",
    "supplyLayoutId",
    "responseSchemaId",
    "policyVersion"
  ] as const;
  if (!keys.every((key) => typeof traceContext[key] === "string" && String(traceContext[key]).length > 0)) {
    return undefined;
  }

  return {
    providerSurfaceId: String(traceContext.providerSurfaceId),
    promptTemplateId: String(traceContext.promptTemplateId),
    promptVersion: String(traceContext.promptVersion),
    contentHash: String(traceContext.contentHash),
    experimentArm: String(traceContext.experimentArm),
    promptContractId: String(traceContext.promptContractId),
    supplyLayoutId: String(traceContext.supplyLayoutId),
    responseSchemaId: String(traceContext.responseSchemaId),
    policyVersion: String(traceContext.policyVersion)
  };
}
