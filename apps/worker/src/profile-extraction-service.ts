// Profile extraction workflow service using registered provider surfaces and trace-only DB writes.
import {
  buildExtractionSourceIndexMap,
  profileExtractionSignalSetSchema,
  qualifiedExtractionMessageId,
  type ProfileExtractionSignalSet
} from "@persona-memory/contracts";
import { ProfileBuildRepository, ProfileBuildRepositoryError, type RecordProfileExtractionTraceResult } from "@persona-memory/db";
import {
  POLICY_VERSION,
  getProviderPromptTemplate,
  getProviderResponseSchema,
  getToolSurface,
  type JsonSchemaObject
} from "@persona-memory/provider-surface";
import { WorkerFinalInvariantError, WorkerFinalValidationError, WorkerProviderError } from "./errors";
import {
  ProfileExtractionProviderError,
  type ProfileExtractionProvider,
  type ProfileExtractionProviderResponse
} from "./profile-extraction-provider";

const profileExtractionMaxOutputTokens = 32768;

export interface RunProfileExtractionInput {
  repository: ProfileBuildRepository;
  provider: ProfileExtractionProvider;
  workspaceId: string;
  profileBuildRunId: string;
}

export interface RunProfileExtractionResult extends RecordProfileExtractionTraceResult {
  signalSet: ProfileExtractionSignalSet;
}

// Runs provider-backed extraction and records only trace/step/toolcall state.
export async function runProfileExtraction(input: RunProfileExtractionInput): Promise<RunProfileExtractionResult> {
  try {
    const registry = resolveExtractionRegistry();
    const prepared = await input.repository.prepareProfileExtractionInput({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId
    });
    const redactedRequest = buildRedactedExtractionRequest(prepared);

    let providerResponse: ProfileExtractionProviderResponse;
    try {
      providerResponse = await input.provider.generateProfileExtraction({
        systemPrompt: registry.prompt.systemPrompt,
        taskPrompt: registry.prompt.taskPrompt,
        jsonSchemaId: registry.outputSchema.schemaId,
        jsonSchema: registry.outputSchema.jsonSchema,
        policyVersion: registry.surface.policyVersion,
        promptTemplateId: registry.prompt.promptTemplateId,
        providerInput: buildProviderExtractionInput(prepared),
        providerSurfaceId: registry.surface.surfaceId,
        maxOutputTokens: profileExtractionMaxOutputTokens
      });
    } catch (error) {
      await input.repository.recordProfileExtractionTrace({
        workspaceId: input.workspaceId,
        profileBuildRunId: input.profileBuildRunId,
        providerSurfaceId: registry.surface.surfaceId,
        promptTemplateId: registry.prompt.promptTemplateId,
        jsonSchemaId: registry.outputSchema.schemaId,
        policyVersion: registry.surface.policyVersion,
        requestHash: prepared.requestHash,
        redactedRequest,
        parseStatus: "failed",
        rejectionReason: redactExtractionError(error)
      });
      throw new WorkerProviderError(redactExtractionError(error));
    }

    const parsed = profileExtractionSignalSetSchema.safeParse(providerResponse.parsedJson);
    if (!parsed.success) {
      await input.repository.recordProfileExtractionTrace({
        workspaceId: input.workspaceId,
        profileBuildRunId: input.profileBuildRunId,
        providerSurfaceId: registry.surface.surfaceId,
        promptTemplateId: registry.prompt.promptTemplateId,
        jsonSchemaId: registry.outputSchema.schemaId,
        policyVersion: registry.surface.policyVersion,
        modelRef: providerResponse.modelRef,
        requestHash: prepared.requestHash,
        redactedRequest,
        redactedResponse: providerResponse.redactedResponse,
        parseStatus: "rejected",
        rejectionReason: parsed.error.issues[0]?.message ?? "Provider extraction output failed schema validation.",
        latencyMs: providerResponse.latencyMs,
        signalCount: 0,
        warningCount: 0,
        ...(providerResponse.tokenUsage === undefined ? {} : { tokenUsage: providerResponse.tokenUsage })
      });
      throw new WorkerFinalValidationError("Provider extraction output failed contract parsing.");
    }

    const signalSet = parsed.data;
    const traceResult = await input.repository.recordProfileExtractionTrace({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      providerSurfaceId: registry.surface.surfaceId,
      promptTemplateId: registry.prompt.promptTemplateId,
      jsonSchemaId: registry.outputSchema.schemaId,
      policyVersion: registry.surface.policyVersion,
      modelRef: providerResponse.modelRef,
      requestHash: prepared.requestHash,
      redactedRequest,
      redactedResponse: {
        ...providerResponse.redactedResponse,
        signalCount: signalSet.signals.length,
        warningCount: signalSet.warnings?.length ?? 0
      },
      parseStatus: "parsed",
      latencyMs: providerResponse.latencyMs,
      signalCount: signalSet.signals.length,
      warningCount: signalSet.warnings?.length ?? 0,
      ...(providerResponse.tokenUsage === undefined ? {} : { tokenUsage: providerResponse.tokenUsage })
    });

    return { ...traceResult, signalSet };
  } catch (error) {
    if (error instanceof WorkerProviderError || error instanceof WorkerFinalValidationError || error instanceof WorkerFinalInvariantError) {
      throw error;
    }

    if (error instanceof ProfileBuildRepositoryError) {
      throw new WorkerFinalInvariantError(error.message);
    }

    throw error;
  }
}

// Resolves required registry entries for profile extraction.
function resolveExtractionRegistry(): {
  surface: NonNullable<ReturnType<typeof getToolSurface>>;
  prompt: NonNullable<ReturnType<typeof getProviderPromptTemplate>>;
  outputSchema: NonNullable<ReturnType<typeof getProviderResponseSchema>>;
} {
  const surface = getToolSurface("profile.extract.signal.v1");
  if (surface === undefined) {
    throw new WorkerFinalInvariantError("Missing profile extraction surface registry entry.");
  }
  const promptTemplateId = surface.promptTemplateId;
  if (promptTemplateId === undefined) {
    throw new WorkerFinalInvariantError("Profile extraction surface is missing prompt template id.");
  }
  const prompt = getProviderPromptTemplate(promptTemplateId);
  const outputSchema = getProviderResponseSchema(surface.outputSchemaId);
  if (prompt === undefined || outputSchema === undefined) {
    throw new WorkerFinalInvariantError("Profile extraction prompt or schema registry entry is missing.");
  }
  if (surface.policyVersion !== POLICY_VERSION) {
    throw new WorkerFinalInvariantError("Profile extraction surface policy version is not active.");
  }

  return { surface, prompt, outputSchema };
}

// Builds provider input with canonical messages and binding context.
// messageId is source-qualified (src{N}:{sourceMessageId}) so references stay unique across
// the multiple source documents of one build; verification resolves the same qualified form.
function buildProviderExtractionInput(prepared: Awaited<ReturnType<ProfileBuildRepository["prepareProfileExtractionInput"]>>): Record<string, unknown> {
  const sourceIndexMap = buildExtractionSourceIndexMap(prepared.run.sourceDocumentIds);
  return {
    profileBuildRunId: prepared.run.id,
    policyVersion: prepared.run.policyVersion,
    promptVersion: prepared.run.promptVersion,
    targetRoles: prepared.targetRoles,
    speakerBindings: prepared.speakerBindings,
    messages: prepared.messages.map((message) => ({
      messageId: qualifiedExtractionMessageId(requireSourceIndex(sourceIndexMap, message.sourceDocumentId), message.sourceMessageId),
      speaker: message.sourceSpeakerLabel,
      text: message.text
    })),
    outputContract:
      "Return { signals: ProfilePatchSignal[], warnings?: string[] }. Do not include backend ids, role ids, source document ids, evidence ref ids, status, or product memory."
  };
}

// Requires the source index for a message that must belong to the run's selected sources.
function requireSourceIndex(sourceIndexMap: Map<string, number>, sourceDocumentId: string): number {
  const sourceIndex = sourceIndexMap.get(sourceDocumentId);
  if (sourceIndex === undefined) {
    throw new WorkerFinalInvariantError(`Extraction message references source '${sourceDocumentId}' outside the build run scope.`);
  }

  return sourceIndex;
}

// Builds a trace-safe request summary without raw conversation text.
function buildRedactedExtractionRequest(prepared: Awaited<ReturnType<ProfileBuildRepository["prepareProfileExtractionInput"]>>): Record<string, unknown> {
  return {
    profileBuildRunId: prepared.run.id,
    requestHash: prepared.requestHash,
    sourceDocumentCount: prepared.run.sourceDocumentIds.length,
    targetRoleCount: prepared.targetRoles.length,
    speakerBindingCount: prepared.speakerBindings.length,
    messageCount: prepared.messages.length
  };
}

// Returns a redacted provider or parser error message for trace storage.
function redactExtractionError(error: unknown): string {
  if (error instanceof ProfileExtractionProviderError || error instanceof Error) {
    return error.message.slice(0, 300);
  }

  return String(error).slice(0, 300);
}

// Keeps imported JSON schema type live for worker package consumers.
export type ProfileExtractionJsonSchema = JsonSchemaObject;
