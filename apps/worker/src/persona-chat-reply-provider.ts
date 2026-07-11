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
  loadTextProviderConfig,
  type ArkCallTraceHook,
  type TextProviderConfig
} from "@persona-memory/ai/client";
import {
  loadLocalModelCallTraceConfig,
  type LocalModelCallTraceConfig
} from "./local-model-call-trace";
import { createLocalTraceArkCallHook } from "./provider-trace-hook";

const personaReplySurfaceId = "persona.reply.generate.v1";
const personaReplyOutputSchemaId = "schema.persona.reply.generate.output.v1";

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

  // Creates a Persona Chat final reply provider on the shared Responses client with local JSONL tracing.
  // reasoningEffort (094 slice 1, env PERSONA_CHAT_REPLY_REASONING_EFFORT) defaults to medium (091/D4).
  // modelCallTraceHook (087-A / 094 slice 2) is the ArtifactStore/DB observability hook; when supplied it
  // runs alongside the existing local JSONL hook (whose env-gated behavior is unchanged) via the client's
  // onCall hook array, so the final reply also lands one 087-A model-call reference row when
  // PERSONA_PROVIDER_TRACE is enabled. Omit it to keep the historical local-only tracing byte-identical.
  constructor(
    config: TextProviderConfig = loadTextProviderConfig(),
    localTraceConfig: LocalModelCallTraceConfig = loadLocalModelCallTraceConfig(),
    reasoningEffort: ReasoningEffort = "medium",
    modelCallTraceHook?: ArkCallTraceHook
  ) {
    const surface = getToolSurface(personaReplySurfaceId);
    const outputSchema = getProviderResponseSchema(personaReplyOutputSchemaId);
    if (surface === undefined || surface.runtime !== "provider" || surface.dbWritePermission !== "trace_only") {
      throw new PersonaChatReplyProviderError("Persona Chat reply provider surface is not registered.", false);
    }
    if (outputSchema === undefined || outputSchema.surfaceId !== personaReplySurfaceId) {
      throw new PersonaChatReplyProviderError("Persona Chat reply provider output schema is not registered.", false);
    }
    const hooks = [
      createLocalTraceArkCallHook(localTraceConfig),
      ...(modelCallTraceHook === undefined ? [] : [modelCallTraceHook])
    ];
    this.client = new ArkResponsesClient(config, { onCall: hooks });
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
      result = await this.client.generateStructuredJson({
        instructions,
        providerInput: userFacingInput,
        schemaName: personaReplyOutputSchemaId,
        jsonSchema: this.jsonSchema,
        reasoningEffort: this.reasoningEffort,
        maxOutputTokens: 1024,
        traceContext: {
          jsonSchemaId: personaReplyOutputSchemaId,
          ...(binding.inputSchemaId === undefined ? {} : { inputSchemaId: binding.inputSchemaId }),
          policyVersion: prompt.policyVersion,
          promptTemplateId: prompt.promptTemplateId,
          providerSurfaceId: personaReplySurfaceId
        }
      });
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
