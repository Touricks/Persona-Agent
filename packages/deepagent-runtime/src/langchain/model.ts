// Custom Ark Responses chat model adapter bridging LangChain messages onto the shared AI transport client.
import { AIMessage, BaseMessage, isAIMessage, isToolMessage } from "@langchain/core/messages";
import { BaseChatModel, type BaseChatModelCallOptions, type BindToolsInput } from "@langchain/core/language_models/chat_models";
import type { ChatResult } from "@langchain/core/outputs";
import type { JsonSchemaObject } from "@persona-memory/ai";
import {
  ArkResponsesClient,
  ArkResponsesClientError,
  type ArkCallTraceHook,
  type ArkFunctionToolSchema,
  type ArkResponsesClientConfig
} from "@persona-memory/ai/client";
import type { PersonaChatProviderToolSchema } from "./tools";

export type ArkResponsesChatModelConfig = ArkResponsesClientConfig;

export interface ArkResponsesChatModelCallOptions extends BaseChatModelCallOptions {
  tools?: readonly (PersonaChatProviderToolSchema | BindToolsInput)[];
  maxOutputTokens?: number;
}

export class PersonaChatLangChainCapabilityError extends Error {
  // Creates a capability error that triggers fixed-runtime fallback.
  constructor(message: string) {
    super(message);
    this.name = "PersonaChatLangChainCapabilityError";
  }
}

export class ArkResponsesChatModel extends BaseChatModel<ArkResponsesChatModelCallOptions> {
  private readonly client: ArkResponsesClient;
  private readonly clientConfig: ArkResponsesChatModelConfig;
  private readonly boundTools: readonly (PersonaChatProviderToolSchema | BindToolsInput)[];
  private readonly boundOptions: Partial<ArkResponsesChatModelCallOptions>;
  // 087 D4 thinking split: undefined leaves the shared client at its default (thinking disabled), which
  // keeps the chat retrieval loop byte-identical; false explicitly enables provider thinking for the
  // profile-build extraction loop. The flag is instance-level so it survives bindTools.
  private readonly thinkingDisabled: boolean | undefined;
  // 087-A observability: an optional trace hook wired into the shared client (every retrieval-loop provider
  // call) and an optional static traceContext threaded onto each generateWithTools call. Both are
  // instance-level so bindTools keeps the same observability posture on the derived model.
  private readonly onCall: ArkCallTraceHook | readonly ArkCallTraceHook[] | undefined;
  private readonly traceContext: Record<string, unknown> | undefined;

  // Creates a LangChain chat model backed by the shared Ark Responses client.
  constructor(
    config: ArkResponsesChatModelConfig,
    bound: {
      tools?: readonly (PersonaChatProviderToolSchema | BindToolsInput)[];
      options?: Partial<ArkResponsesChatModelCallOptions>;
      thinkingDisabled?: boolean;
      onCall?: ArkCallTraceHook | readonly ArkCallTraceHook[];
      traceContext?: Record<string, unknown>;
    } = {}
  ) {
    super({});
    this.clientConfig = config;
    this.client = new ArkResponsesClient(config, bound.onCall === undefined ? {} : { onCall: bound.onCall });
    this.boundTools = bound.tools ?? [];
    this.boundOptions = bound.options ?? {};
    this.thinkingDisabled = bound.thinkingDisabled;
    this.onCall = bound.onCall;
    this.traceContext = bound.traceContext;
  }

  // Binds tool definitions into the model call options used by LangGraph/LangChain. The thinking
  // configuration and 087-A observability seams are preserved onto the new instance so bound models keep
  // the same thinking posture and continue emitting attributed trace events.
  override bindTools(tools: BindToolsInput[], kwargs?: Partial<ArkResponsesChatModelCallOptions>) {
    return new ArkResponsesChatModel(this.clientConfig, {
      tools,
      options: kwargs ?? {},
      ...(this.thinkingDisabled === undefined ? {} : { thinkingDisabled: this.thinkingDisabled }),
      ...(this.onCall === undefined ? {} : { onCall: this.onCall }),
      ...(this.traceContext === undefined ? {} : { traceContext: this.traceContext })
    }) as never;
  }

  // Returns the LangChain model type marker.
  _llmType(): string {
    return "ark_responses_chat";
  }

  // Verifies the configured endpoint can produce function_call output items.
  async ensureFunctionCallingAvailable(): Promise<void> {
    try {
      await this.client.ensureFunctionCallingAvailable();
    } catch (error) {
      throw toCapabilityError(error);
    }
  }

  // Calls the Responses endpoint and converts output items into an AIMessage.
  async _generate(messages: BaseMessage[], options: this["ParsedCallOptions"]): Promise<ChatResult> {
    await this.ensureFunctionCallingAvailable();
    const mergedOptions = this.mergeCallOptions(options);
    let result: Awaited<ReturnType<ArkResponsesClient["generateWithTools"]>>;
    try {
      result = await this.client.generateWithTools({
        inputItems: messages.flatMap(messageToResponseInputItems),
        tools: normalizeProviderTools(mergedOptions.tools ?? []),
        toolChoice: normalizeToolChoice(mergedOptions.tool_choice),
        maxOutputTokens: mergedOptions.maxOutputTokens ?? 1024,
        ...(this.thinkingDisabled === undefined ? {} : { thinkingDisabled: this.thinkingDisabled }),
        ...(this.traceContext === undefined ? {} : { traceContext: this.traceContext })
      });
    } catch (error) {
      throw toCapabilityError(error);
    }
    const toolCalls = result.functionCalls.map((toolCall) => ({
      name: toolCall.name,
      args: toolCall.args,
      id: toolCall.callId,
      type: "tool_call" as const
    }));
    const responseMetadata = {
      ...(result.responseId === null ? {} : { id: result.responseId }),
      ...(result.providerStatus === null ? {} : { status: result.providerStatus }),
      ...(result.tokenUsage === null ? {} : { usage: result.tokenUsage })
    };
    const message = new AIMessage({
      content: result.outputText,
      response_metadata: responseMetadata,
      ...(toolCalls.length === 0 ? {} : { tool_calls: toolCalls })
    });

    return {
      generations: [{ text: result.outputText, message }],
      llmOutput: {
        responseId: result.responseId,
        status: result.providerStatus,
        usage: result.tokenUsage
      }
    };
  }

  // Merges LangChain-bound options with per-call overrides.
  private mergeCallOptions(options: ArkResponsesChatModelCallOptions): ArkResponsesChatModelCallOptions {
    return {
      ...this.boundOptions,
      ...options,
      tools: [...this.boundTools, ...(options.tools ?? [])]
    };
  }
}

// Builds the model adapter from the worker text provider config shape. Pass thinkingDisabled:false to
// enable provider thinking (087 D4 profile-build loop); omit it to keep the client default (disabled).
// Pass onCall + traceContext (087-A) to attribute every retrieval-loop provider call to the active chat
// turn; omit them (profile-build) so no chat model-call reference rows are written.
export function createArkResponsesChatModel(
  config: ArkResponsesChatModelConfig,
  options: { thinkingDisabled?: boolean; onCall?: ArkCallTraceHook | readonly ArkCallTraceHook[]; traceContext?: Record<string, unknown> } = {}
): ArkResponsesChatModel {
  return new ArkResponsesChatModel(config, {
    ...(options.thinkingDisabled === undefined ? {} : { thinkingDisabled: options.thinkingDisabled }),
    ...(options.onCall === undefined ? {} : { onCall: options.onCall }),
    ...(options.traceContext === undefined ? {} : { traceContext: options.traceContext })
  });
}

// Wraps transport failures into the capability error that triggers fixed-runtime fallback.
function toCapabilityError(error: unknown): PersonaChatLangChainCapabilityError {
  if (error instanceof PersonaChatLangChainCapabilityError) {
    return error;
  }
  if (error instanceof ArkResponsesClientError) {
    return new PersonaChatLangChainCapabilityError(error.message);
  }

  return new PersonaChatLangChainCapabilityError(error instanceof Error ? error.message : "Provider request failed.");
}

// Converts a LangChain message into one or more Responses input items.
function messageToResponseInputItems(message: BaseMessage): Record<string, unknown>[] {
  const messageType = message._getType();
  const text = messageContentText(message.content);
  if (messageType === "system") {
    return [{ role: "system", content: [{ type: "input_text", text }] }];
  }
  if (messageType === "ai") {
    const toolCalls = extractMessageToolCalls(message);
    return [
      // An assistant output_text item echoed back as multi-turn input MUST be a fully-formed
      // OutputItem: it needs both type:"message" and status:"completed" (Ark Responses rejects it
      // with HTTP 400 "missing input.type" / "missing input.status" otherwise), matching the fields
      // already set on the function_call / function_call_output items below. This surfaces only with
      // the 084 real multi-turn history, where a prior assistant reply re-enters the request.
      ...(text.length === 0 ? [] : [{ type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text }] }]),
      ...toolCalls.map((toolCall) => ({
        type: "function_call",
        call_id: toolCall.id,
        name: toolCall.name,
        arguments: JSON.stringify(toolCall.args),
        status: "completed"
      }))
    ];
  }
  if (messageType === "tool") {
    return [
      {
        type: "function_call_output",
        call_id: extractToolMessageCallId(message),
        output: text,
        status: "completed"
      }
    ];
  }

  return [{ role: "user", content: [{ type: "input_text", text }] }];
}

// Extracts LangChain AIMessage tool calls for Responses continuation input (direction E: reads the
// typed AIMessage.tool_calls after an isAIMessage guard, no cast).
function extractMessageToolCalls(message: BaseMessage): Array<{ id: string; name: string; args: Record<string, unknown> }> {
  if (!isAIMessage(message)) {
    return [];
  }
  return (message.tool_calls ?? []).map((toolCall, index) => ({
    id: toolCall.id ?? `tool_call_${index}`,
    name: toolCall.name,
    args: isRecord(toolCall.args) ? toolCall.args : {}
  }));
}

// Extracts the provider call id stored on a LangChain ToolMessage (direction B: reads the typed
// ToolMessage.tool_call_id after an isToolMessage guard, no legacy `?? toolCallId` double-guess —
// the unified internal id name is toolCallId, but the LangChain field is tool_call_id).
function extractToolMessageCallId(message: BaseMessage): string {
  if (isToolMessage(message)) {
    const callId = message.tool_call_id;
    if (typeof callId === "string" && callId.length > 0) {
      return callId;
    }
  }

  return "tool_call_unknown";
}

// Converts bound LangChain tools or already-normalized schemas into provider function tools.
function normalizeProviderTools(tools: readonly (PersonaChatProviderToolSchema | BindToolsInput)[]): ArkFunctionToolSchema[] {
  return tools.map((entry) => {
    if (isPersonaChatProviderToolSchema(entry)) {
      return entry;
    }
    const record = entry as Record<string, unknown>;
    return {
      type: "function",
      name: typeof record.name === "string" ? record.name : "persona_chat_tool",
      description: typeof record.description === "string" ? record.description : "Persona Chat tool.",
      parameters: schemaToJsonSchema(record.schema),
      strict: true
    };
  });
}

// Normalizes tool_choice for the Responses endpoint.
function normalizeToolChoice(toolChoice: ArkResponsesChatModelCallOptions["tool_choice"]): unknown {
  if (toolChoice === undefined || toolChoice === "auto") {
    return "auto";
  }
  if (toolChoice === "any") {
    return "required";
  }
  if (typeof toolChoice === "string") {
    return { type: "function", name: toolChoice };
  }

  return toolChoice;
}

// Narrows normalized Persona Chat tool schemas.
function isPersonaChatProviderToolSchema(value: unknown): value is PersonaChatProviderToolSchema {
  return isRecord(value) && value.type === "function" && typeof value.name === "string" && value.strict === true;
}

// Converts known JSON schema records and falls back to a closed empty object schema.
function schemaToJsonSchema(schema: unknown): JsonSchemaObject {
  if (isRecord(schema) && schema.type === "object") {
    return schema as JsonSchemaObject;
  }

  return { type: "object", properties: {}, additionalProperties: false };
}

// Converts message content into plain text for the Responses input transcript.
function messageContentText(content: BaseMessage["content"]): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : JSON.stringify(part)))
    .join("\n");
}

// Narrows unknown values to records.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
