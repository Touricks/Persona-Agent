// Custom Ark Responses chat model adapter for Persona Chat LangChain runtime.
import { AIMessage, BaseMessage } from "@langchain/core/messages";
import { BaseChatModel, type BaseChatModelCallOptions, type BindToolsInput } from "@langchain/core/language_models/chat_models";
import type { ChatResult } from "@langchain/core/outputs";
import type { JsonSchemaObject } from "@persona-memory/provider-surface";
import type { PersonaChatProviderToolSchema } from "./tools";

export interface ArkResponsesChatModelConfig {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
  timeoutMs?: number;
}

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

const defaultTimeoutMs = 300000;
let functionCallingProbe: Promise<void> | undefined;

export class ArkResponsesChatModel extends BaseChatModel<ArkResponsesChatModelCallOptions> {
  private readonly config: Required<ArkResponsesChatModelConfig>;
  private readonly boundTools: readonly (PersonaChatProviderToolSchema | BindToolsInput)[];
  private readonly boundOptions: Partial<ArkResponsesChatModelCallOptions>;

  // Creates a LangChain chat model backed by the raw Ark Responses endpoint.
  constructor(
    config: ArkResponsesChatModelConfig,
    bound: {
      tools?: readonly (PersonaChatProviderToolSchema | BindToolsInput)[];
      options?: Partial<ArkResponsesChatModelCallOptions>;
    } = {}
  ) {
    super({});
    this.config = {
      baseUrl: normalizeResponsesBaseUrl(config.baseUrl),
      endpointId: config.endpointId,
      apiKey: config.apiKey,
      timeoutMs: config.timeoutMs ?? defaultTimeoutMs
    };
    this.boundTools = bound.tools ?? [];
    this.boundOptions = bound.options ?? {};
  }

  // Binds tool definitions into the model call options used by LangGraph/LangChain.
  override bindTools(tools: BindToolsInput[], kwargs?: Partial<ArkResponsesChatModelCallOptions>) {
    return new ArkResponsesChatModel(this.config, { tools, options: kwargs ?? {} }) as never;
  }

  // Returns the LangChain model type marker.
  _llmType(): string {
    return "ark_responses_chat";
  }

  // Verifies the configured endpoint can produce function_call output items.
  async ensureFunctionCallingAvailable(): Promise<void> {
    functionCallingProbe ??= probeFunctionCalling(this.config);
    await functionCallingProbe;
  }

  // Calls the Responses endpoint and converts output items into an AIMessage.
  async _generate(messages: BaseMessage[], options: this["ParsedCallOptions"]): Promise<ChatResult> {
    await this.ensureFunctionCallingAvailable();
    const response = await callResponses(this.config, buildResponsesRequestBody(this.config.endpointId, messages, this.mergeCallOptions(options)));
    const outputText = extractOutputText(response);
    const toolCalls = extractFunctionToolCalls(response);
    const responseMetadata = {
      ...(typeof response.id === "string" ? { id: response.id } : {}),
      ...(typeof response.status === "string" ? { status: response.status } : {}),
      ...(response.usage === undefined ? {} : { usage: response.usage })
    };
    const message = new AIMessage({
      content: outputText,
      response_metadata: responseMetadata,
      ...(toolCalls.length === 0 ? {} : { tool_calls: toolCalls })
    });

    return {
      generations: [{ text: outputText, message }],
      llmOutput: {
        responseId: typeof response.id === "string" ? response.id : null,
        status: response.status ?? null,
        usage: response.usage ?? null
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

// Builds the model adapter from the worker text provider config shape.
export function createArkResponsesChatModel(config: ArkResponsesChatModelConfig): ArkResponsesChatModel {
  return new ArkResponsesChatModel(config);
}

// Runs a process-level function-calling probe against the provider.
async function probeFunctionCalling(config: Required<ArkResponsesChatModelConfig>): Promise<void> {
  const body = await callResponses(config, {
    model: config.endpointId,
    store: false,
    stream: false,
    max_output_tokens: 256,
    thinking: { type: "disabled" },
    tools: [
      {
        type: "function",
        name: "persona_chat_capability_probe",
        description: "Capability probe.",
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            ok: { type: "string" }
          },
          required: ["ok"]
        },
        strict: true
      }
    ],
    tool_choice: "required",
    input: [
      {
        role: "user",
        content: [{ type: "input_text", text: "Call persona_chat_capability_probe with ok=ready." }]
      }
    ]
  });

  if (extractFunctionToolCalls(body).length === 0) {
    throw new PersonaChatLangChainCapabilityError("Provider did not return a function_call item during Persona Chat probe.");
  }
}

// Calls the raw Responses endpoint with timeout and redacted failure messages.
async function callResponses(config: Required<ArkResponsesChatModelConfig>, requestBody: Record<string, unknown>): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetch(`${config.baseUrl.replace(/\/$/u, "")}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });
    const bodyText = await response.text();
    const body = parseResponseBody(bodyText);
    if (!response.ok) {
      throw new PersonaChatLangChainCapabilityError(`Provider request failed with HTTP ${response.status}: ${summarizeProviderErrorBody(body)}`);
    }
    if (body.status !== "completed") {
      throw new PersonaChatLangChainCapabilityError(`Provider response status was '${String(body.status ?? "unknown")}'.`);
    }

    return body;
  } catch (error) {
    if (error instanceof PersonaChatLangChainCapabilityError) {
      throw error;
    }

    throw new PersonaChatLangChainCapabilityError(error instanceof Error ? error.message : "Provider request failed.");
  } finally {
    clearTimeout(timer);
  }
}

// Extracts a concise provider error message without including request secrets.
function summarizeProviderErrorBody(body: Record<string, unknown>): string {
  const error = body.error;
  if (isRecord(error)) {
    const message = typeof error.message === "string" ? error.message : undefined;
    const code = typeof error.code === "string" ? error.code : undefined;
    return [code, message].filter((value): value is string => value !== undefined && value.length > 0).join(" ").slice(0, 500);
  }
  const message = typeof body.message === "string" ? body.message : undefined;
  return (message ?? "no provider error body").slice(0, 500);
}

// Builds the Responses API request body from LangChain messages and tool schemas.
function buildResponsesRequestBody(
  endpointId: string,
  messages: readonly BaseMessage[],
  options: ArkResponsesChatModelCallOptions
): Record<string, unknown> {
  const tools = normalizeProviderTools(options.tools ?? []);

  return {
    model: endpointId,
    store: false,
    stream: false,
    max_output_tokens: options.maxOutputTokens ?? 1024,
    thinking: { type: "disabled" },
    ...(tools.length === 0 ? {} : { tools, tool_choice: normalizeToolChoice(options.tool_choice) }),
    input: messages.flatMap(messageToResponseInputItems)
  };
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
      ...(text.length === 0 ? [] : [{ role: "assistant", content: [{ type: "output_text", text }] }]),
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

// Extracts LangChain AIMessage tool calls for Responses continuation input.
function extractMessageToolCalls(message: BaseMessage): Array<{ id: string; name: string; args: Record<string, unknown> }> {
  const record = message as unknown as { tool_calls?: Array<{ id?: string; name: string; args?: unknown }> };
  return (record.tool_calls ?? []).map((toolCall, index) => ({
    id: toolCall.id ?? `tool_call_${index}`,
    name: toolCall.name,
    args: isRecord(toolCall.args) ? toolCall.args : {}
  }));
}

// Extracts the provider call id stored on a LangChain ToolMessage.
function extractToolMessageCallId(message: BaseMessage): string {
  const record = message as unknown as Record<string, unknown>;
  const callId = record.tool_call_id ?? record.toolCallId;
  return typeof callId === "string" && callId.length > 0 ? callId : "tool_call_unknown";
}

// Converts bound LangChain tools or already-normalized schemas into provider function tools.
function normalizeProviderTools(tools: readonly (PersonaChatProviderToolSchema | BindToolsInput)[]): PersonaChatProviderToolSchema[] {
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

// Extracts provider output text from Responses API shapes.
function extractOutputText(body: Record<string, unknown>): string {
  if (typeof body.output_text === "string") {
    return body.output_text;
  }
  const output = Array.isArray(body.output) ? body.output : [];
  return output
    .filter(isRecord)
    .filter((item) => item.type === "message")
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .filter(isRecord)
    .filter((content) => content.type === "output_text")
    .map((content) => (typeof content.text === "string" ? content.text : ""))
    .join("");
}

// Extracts function_call output items as LangChain AIMessage tool calls.
function extractFunctionToolCalls(body: Record<string, unknown>): Array<{ name: string; args: Record<string, unknown>; id: string; type: "tool_call" }> {
  const output = Array.isArray(body.output) ? body.output : [];
  return output
    .filter(isRecord)
    .filter((item) => item.type === "function_call" && typeof item.name === "string")
    .map((item, index) => ({
      name: String(item.name),
      args: parseToolArguments(item.arguments),
      id: typeof item.call_id === "string" ? item.call_id : typeof item.id === "string" ? item.id : `tool_call_${index}`,
      type: "tool_call" as const
    }));
}

// Parses provider tool arguments whether returned as JSON text or an object.
function parseToolArguments(value: unknown): Record<string, unknown> {
  if (isRecord(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return {};
  }
  try {
    const parsed = JSON.parse(value);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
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

// Parses a provider JSON response body.
function parseResponseBody(bodyText: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(bodyText);
    return isRecord(parsed) ? parsed : {};
  } catch {
    throw new PersonaChatLangChainCapabilityError("Provider response was not valid JSON.");
  }
}

// Normalizes TEXT_BASE_URL values before appending /responses.
function normalizeResponsesBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/responses\/?$/u, "").replace(/\/$/u, "");
}

// Narrows unknown values to records.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
