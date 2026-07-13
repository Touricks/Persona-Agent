// External provider boundary for Persona Chat final replies over the shared AI Responses client.
import {
  personaChatFinalOutputSchema,
  personaReplyGenerateInputSchema,
  type PersonaChatFinalOutput,
  type PersonaReplyGenerateInput
} from "@persona-memory/contracts";
import {
  getProviderResponseSchema,
  getToolSurface,
  resolveActivePrompt,
  resolveActivePromptBinding,
  ActivePromptResolutionError,
  type JsonSchemaObject,
  type ProviderPromptTemplateEntry,
  type ReasoningEffort
} from "@persona-memory/ai";
import {
  ArkResponsesClient,
  ArkResponsesClientError,
  createArkPromptTraceIdentity,
  loadTextProviderConfig,
  type ArkCallTraceHook,
  type TextProviderConfig
} from "@persona-memory/ai/client";
import { runWithWorkspaceModelCallOrigin } from "./provider-call-context";

const personaReplySurfaceId = "persona.reply.generate.v1";
const personaReplyOutputSchemaId = "schema.persona.reply.generate.output.v1";
const personaReplyPromptContractId = "persona.reply.generate.contract.status_locked.v1";
const personaReplySupplyLayoutId = "persona.reply.generate.supply.persona_identity_between_system_task.v1";

export type PersonaChatReplyProviderRequest = PersonaReplyGenerateInput;

export interface PersonaChatReplyProviderResponse {
  responseId: string | null;
  modelRef: string;
  finalOutput: PersonaChatFinalOutput;
  outputTextLength: number;
  redactedResponse: Record<string, unknown>;
  tokenUsage?: Record<string, unknown>;
  latencyMs: number;
}

export interface PersonaChatReplyProvider {
  generatePersonaReply(request: PersonaChatReplyProviderRequest): Promise<PersonaChatReplyProviderResponse>;
}

export class PersonaChatReplyProviderError extends Error {
  readonly retryable: boolean;

  // Creates a provider boundary error with retry classification metadata.
  constructor(message: string, retryable = true) {
    super(message);
    this.name = "PersonaChatReplyProviderError";
    this.retryable = retryable;
  }
}

export class ResponsesPersonaChatReplyProvider implements PersonaChatReplyProvider {
  private readonly client: ArkResponsesClient;
  private readonly jsonSchema: JsonSchemaObject;
  private readonly reasoningEffort: ReasoningEffort;

  // Creates a Persona Chat final reply provider. Its only active observability hook is the ADR-022
  // workspace handoff; the former local JSONL and 087 Chat-reference writers are not wired.
  // reasoningEffort (094 slice 1, env PERSONA_CHAT_REPLY_REASONING_EFFORT) defaults to medium (091/D4).
  // modelCallTraceHook is the ADR-022 handoff. It is deliberately best-effort and does not alter
  // reply semantics when capture or projection later fails.
  constructor(
    config: TextProviderConfig = loadTextProviderConfig(),
    _retiredLocalTraceConfig: unknown = undefined,
    reasoningEffort: ReasoningEffort = "medium",
    modelCallTraceHook?: ArkCallTraceHook | readonly ArkCallTraceHook[]
  ) {
    const surface = getToolSurface(personaReplySurfaceId);
    const outputSchema = getProviderResponseSchema(personaReplyOutputSchemaId);
    if (surface === undefined || surface.runtime !== "provider" || surface.dbWritePermission !== "trace_only") {
      throw new PersonaChatReplyProviderError("Persona Chat reply provider surface is not registered.", false);
    }
    if (outputSchema === undefined || outputSchema.surfaceId !== personaReplySurfaceId) {
      throw new PersonaChatReplyProviderError("Persona Chat reply provider output schema is not registered.", false);
    }
    const hooks = modelCallTraceHook === undefined ? [] : Array.isArray(modelCallTraceHook) ? modelCallTraceHook : [modelCallTraceHook];
    this.client = new ArkResponsesClient(config, hooks.length === 0 ? {} : { onCall: hooks });
    this.jsonSchema = outputSchema.jsonSchema;
    this.reasoningEffort = reasoningEffort;
  }

  // Calls the configured Responses API endpoint and returns parsed final reply output. The
  // ADR-017 Voice-Core personaIdentity travels in the TRUE system position: it is spliced between
  // the prompt's systemPrompt and taskPrompt inside instructions, and stripped from the user-side
  // providerInput JSON so identity and evidence stay physically separated (P7 L1).
  async generatePersonaReply(request: PersonaChatReplyProviderRequest): Promise<PersonaChatReplyProviderResponse> {
    const parsedRequest = personaReplyGenerateInputSchema.parse(request);
    const prompt = requirePersonaReplyPromptTemplate();
    const binding = resolveActivePromptBinding(personaReplySurfaceId);
    const { personaIdentity, ...userFacingInput } = parsedRequest;
    const instructions =
      personaIdentity === undefined
        ? `${prompt.systemPrompt}\n\n${prompt.taskPrompt}`
        : `${prompt.systemPrompt}\n\n${personaIdentity}\n\n${prompt.taskPrompt}`;
    let result: Awaited<ReturnType<ArkResponsesClient["generateStructuredJson"]>>;
    try {
      result = await runWithWorkspaceModelCallOrigin(
        { kind: "persona_chat.final_reply" },
        () =>
          this.client.generateStructuredJson({
            instructions,
            providerInput: userFacingInput,
            schemaName: personaReplyOutputSchemaId,
            jsonSchema: this.jsonSchema,
            reasoningEffort: this.reasoningEffort,
            maxOutputTokens: 1024,
            traceContext: {
              ...createArkPromptTraceIdentity({
                prompt,
                providerSurfaceId: personaReplySurfaceId,
                promptContractId: personaReplyPromptContractId,
                supplyLayoutId: personaReplySupplyLayoutId,
                responseSchemaId: personaReplyOutputSchemaId
              }),
              jsonSchemaId: personaReplyOutputSchemaId,
              ...(binding.inputSchemaId === undefined ? {} : { inputSchemaId: binding.inputSchemaId })
            }
          })
      );
    } catch (error) {
      if (error instanceof ArkResponsesClientError) {
        throw new PersonaChatReplyProviderError(error.message, error.retryable);
      }

      throw new PersonaChatReplyProviderError(error instanceof Error ? error.message : "Provider request failed.", true);
    }

    const finalOutput = parsePersonaChatFinalOutputFromProvider(result.parsedJson);
    return {
      responseId: result.responseId,
      modelRef: result.modelRef,
      finalOutput,
      outputTextLength: result.outputTextLength,
      redactedResponse: {
        responseId: result.responseId,
        status: "completed",
        outputTextLength: result.outputTextLength,
        optionalActionHint: finalOutput.optionalActionHint ?? null
      },
      ...(result.tokenUsage === undefined ? {} : { tokenUsage: result.tokenUsage }),
      latencyMs: result.latencyMs
    };
  }
}

// Resolves the active Persona Chat reply prompt template, honoring AI_PROMPT_OVERRIDES.
function requirePersonaReplyPromptTemplate(): ProviderPromptTemplateEntry {
  try {
    return resolveActivePrompt(personaReplySurfaceId);
  } catch (error) {
    if (error instanceof ActivePromptResolutionError) {
      throw new PersonaChatReplyProviderError(error.message, false);
    }

    throw new PersonaChatReplyProviderError("Persona Chat reply prompt template is not registered.", false);
  }
}

// Parses provider output through the status-free Persona Chat final schema.
function parsePersonaChatFinalOutputFromProvider(parsedJson: unknown): PersonaChatFinalOutput {
  try {
    return personaChatFinalOutputSchema.parse(parsedJson);
  } catch (error) {
    throw new PersonaChatReplyProviderError(
      error instanceof Error ? `Provider final reply schema invalid: ${error.message}` : "Provider final reply schema invalid.",
      false
    );
  }
}
