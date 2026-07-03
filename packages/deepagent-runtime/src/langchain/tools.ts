// LangChain tool wrappers for the Persona Chat registry allowlist.
import {
  getChatHistoryBlockInputSchema,
  getRelationshipProfileBlockInputSchema,
  getRoleProfileBlockInputSchema,
  listWorkspaceRolesToolInputSchema,
  personaReplySignalsSchema,
  profileReadToolOutputSchema,
  searchTopicProfileBlockInputSchema,
  type PersonaReplySignals,
  type ProfileReadToolOutput
} from "@persona-memory/contracts";
import {
  getDeepAgentConfig,
  getProviderResponseSchema,
  getToolSurface,
  listToolSurfaces,
  type JsonSchemaObject,
  type SurfaceId,
  type ToolSurfaceEntry
} from "@persona-memory/provider-surface";
import type { PersonaChatProfileReadToolReader, PersonaChatReplyPersistenceToolCallInput } from "../orchestrator";
import { PersonaChatTraceBuffer } from "./trace-bridge";

export type PersonaChatLangChainToolName =
  | "list_workspace_roles"
  | "get_role_profile_block"
  | "get_relationship_profile_block"
  | "search_topic_profile_block"
  | "get_chat_history_block"
  | "emit_persona_reply_signals";

export interface PersonaChatLangChainToolCallResult {
  content: string;
  profileBlock?: string;
  signals?: PersonaReplySignals;
}

export interface PersonaChatLangChainTool {
  name: PersonaChatLangChainToolName;
  surfaceId: SurfaceId;
  surface: ToolSurfaceEntry;
  inputSchema: JsonSchemaObject;
  description: string;
  call(input: unknown): Promise<PersonaChatLangChainToolCallResult>;
}

export interface PersonaChatProviderToolSchema {
  type: "function";
  name: string;
  description: string;
  parameters: JsonSchemaObject;
  strict: true;
}

const configId = "deepagent.persona_chat_orchestrator.v1";

// Creates Persona Chat LangChain tools from the provider-surface allowlist.
export function createPersonaChatLangChainTools(input: {
  reader: PersonaChatProfileReadToolReader;
  traceBuffer: PersonaChatTraceBuffer;
}): readonly PersonaChatLangChainTool[] {
  const config = getDeepAgentConfig(configId);
  const allowlist = config?.toolAllowlist ?? [];

  return allowlist.map((surfaceId) => createLangChainToolForSurface(surfaceId, input.reader, input.traceBuffer));
}

// Converts registered tool wrappers into OpenAI/Responses-compatible function schemas.
export function createPersonaChatProviderToolSchemas(tools: readonly PersonaChatLangChainTool[]): readonly PersonaChatProviderToolSchema[] {
  return tools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: tool.inputSchema,
    strict: true
  }));
}

// Appends a rejected trace row for model-requested tools outside the allowlist.
export function appendRejectedUnknownToolCall(
  traceBuffer: PersonaChatTraceBuffer,
  toolName: string,
  args: unknown,
  reason = "Tool is not in deepagent.persona_chat_orchestrator.v1 toolAllowlist."
): PersonaChatReplyPersistenceToolCallInput {
  const surface = listToolSurfaces().find((entry) => entry.toolName === toolName);
  const toolCall: PersonaChatReplyPersistenceToolCallInput = {
    toolName,
    toolKind: surface?.dbWritePermission === "workflow_control" ? "workflow_control" : "trace",
    inputSummary: summarizeToolInput(args),
    outputSummary: { error: reason },
    status: "rejected"
  };
  traceBuffer.append(toolCall);

  return toolCall;
}

// Creates one concrete tool wrapper for a registered surface id.
function createLangChainToolForSurface(
  surfaceId: SurfaceId,
  reader: PersonaChatProfileReadToolReader,
  traceBuffer: PersonaChatTraceBuffer
): PersonaChatLangChainTool {
  const surface = requireLangChainToolSurface(surfaceId);
  const inputSchema = requireInputJsonSchema(surface);
  const common = {
    surfaceId,
    surface,
    inputSchema,
    description: surface.description
  } satisfies Pick<PersonaChatLangChainTool, "surfaceId" | "surface" | "inputSchema" | "description">;

  switch (surface.toolName) {
    case "list_workspace_roles":
      return {
        ...common,
        name: "list_workspace_roles",
        async call(input: unknown) {
          const parsed = listWorkspaceRolesToolInputSchema.parse(input);
          const output = profileReadToolOutputSchema.parse(await reader.listWorkspaceRoles(parsed));
          appendReadToolTrace(traceBuffer, surface.toolName, parsed, output);
          return { content: output.profileBlock, profileBlock: output.profileBlock };
        }
      };
    case "get_role_profile_block":
      return {
        ...common,
        name: "get_role_profile_block",
        async call(input: unknown) {
          const parsed = getRoleProfileBlockInputSchema.parse(input);
          const output = profileReadToolOutputSchema.parse(await reader.getRoleProfileBlock(parsed));
          appendReadToolTrace(traceBuffer, surface.toolName, parsed, output);
          return { content: output.profileBlock, profileBlock: output.profileBlock };
        }
      };
    case "get_relationship_profile_block":
      return {
        ...common,
        name: "get_relationship_profile_block",
        async call(input: unknown) {
          const parsed = getRelationshipProfileBlockInputSchema.parse(input);
          const output = profileReadToolOutputSchema.parse(await reader.getRelationshipProfileBlock(parsed));
          appendReadToolTrace(traceBuffer, surface.toolName, parsed, output);
          return { content: output.profileBlock, profileBlock: output.profileBlock };
        }
      };
    case "search_topic_profile_block":
      return {
        ...common,
        name: "search_topic_profile_block",
        async call(input: unknown) {
          const parsed = searchTopicProfileBlockInputSchema.parse(input);
          const output = profileReadToolOutputSchema.parse(await reader.searchTopicProfileBlock(parsed));
          appendReadToolTrace(traceBuffer, surface.toolName, parsed, output);
          return { content: output.profileBlock, profileBlock: output.profileBlock };
        }
      };
    case "get_chat_history_block":
      return {
        ...common,
        name: "get_chat_history_block",
        async call(input: unknown) {
          const parsed = getChatHistoryBlockInputSchema.parse(input);
          const output = profileReadToolOutputSchema.parse(await reader.getChatHistoryBlock(parsed));
          appendReadToolTrace(traceBuffer, surface.toolName, parsed, output);
          return { content: output.profileBlock, profileBlock: output.profileBlock };
        }
      };
    case "emit_persona_reply_signals":
      return {
        ...common,
        name: "emit_persona_reply_signals",
        async call(input: unknown) {
          const signals = personaReplySignalsSchema.parse(input);
          traceBuffer.append({
            toolName: surface.toolName,
            toolKind: "reply_status",
            inputSummary: {
              ambiguitySignalCount: signals.ambiguitySignals.length,
              missingProfileSignalCount: signals.missingProfileSignals.length,
              topicHint: signals.topicHint
            },
            outputSummary: signals,
            status: "succeeded"
          });
          return { content: JSON.stringify(signals), signals };
        }
      };
    default:
      throw new Error(`Unsupported Persona Chat LangChain tool surface '${surfaceId}'.`);
  }
}

// Verifies a tool surface can be exposed to the LangChain Persona Chat loop.
function requireLangChainToolSurface(surfaceId: SurfaceId): ToolSurfaceEntry {
  const surface = getToolSurface(surfaceId);
  if (surface === undefined) {
    throw new Error(`Persona Chat LangChain surface '${surfaceId}' is not registered.`);
  }
  if (!surface.allowedCallers.includes("persona_chat")) {
    throw new Error(`Persona Chat LangChain surface '${surfaceId}' is not callable by persona_chat.`);
  }
  if (surface.dbWritePermission === "workflow_control") {
    throw new Error(`Workflow-control surface '${surfaceId}' cannot be used by Persona Chat LangChain runtime.`);
  }
  if (surface.runtime !== "read_tool" && surface.surfaceId !== "persona.reply_signals.emit.v1") {
    throw new Error(`Persona Chat LangChain surface '${surfaceId}' is outside the six-tool allowlist.`);
  }

  return surface;
}

// Resolves the JSON schema registered for a tool input.
function requireInputJsonSchema(surface: ToolSurfaceEntry): JsonSchemaObject {
  const schema = getProviderResponseSchema(surface.inputSchemaId);
  if (schema === undefined) {
    throw new Error(`Missing input schema '${surface.inputSchemaId}' for '${surface.surfaceId}'.`);
  }

  return schema.jsonSchema;
}

// Buffers a read-tool trace row without storing full string block contents.
function appendReadToolTrace(
  traceBuffer: PersonaChatTraceBuffer,
  toolName: string,
  input: Record<string, unknown>,
  output: ProfileReadToolOutput
): void {
  traceBuffer.append({
    toolName,
    toolKind: "profile_read",
    inputSummary: summarizeToolInput(input),
    outputSummary: summarizeProfileBlock(output.profileBlock),
    status: "succeeded"
  });
}

// Summarizes model tool input without storing raw prompt-scale values.
function summarizeToolInput(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { inputType: typeof input };
  }

  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, typeof value === "string" && value.length > 120 ? `${value.slice(0, 120)}...` : value])
  );
}

// Summarizes a string block for persisted tool-call output metadata.
function summarizeProfileBlock(profileBlock: string): Record<string, unknown> {
  return {
    outputLength: profileBlock.length,
    blockIds: [...profileBlock.matchAll(/^blockId:\s*(\S+)$/gimu)].map((match) => match[1]).filter((value): value is string => value !== undefined),
    section: firstRegexCapture(profileBlock, /^section:\s*(.+)$/imu)
  };
}

// Returns the first regex capture or undefined.
function firstRegexCapture(value: string, pattern: RegExp): string | undefined {
  const capture = pattern.exec(value)?.[1]?.trim();
  return capture === undefined || capture.length === 0 ? undefined : capture;
}
