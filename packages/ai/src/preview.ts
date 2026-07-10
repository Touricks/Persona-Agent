// Secret-free provider request previews assembled purely from the registry for console debugging.
import { resolveActivePrompt } from "./active-versions";
import { providerPromptTemplates } from "./prompts/index";
import { getDeepAgentConfig, getProviderResponseSchema, getToolSurface } from "./registry";
import type { ProviderPromptTemplateEntry, ProviderResponseSchemaEntry, SurfaceId } from "./types";

const endpointIdPlaceholder = "<TEXT_ENDPOINT_ID>";
const sampleInputPlaceholder = "<PASTE_INPUT_JSON_HERE>";
// Marks where the orchestrator splices the composed personaIdentity supply between systemPrompt and
// taskPrompt at runtime (087 §3): the preview mirrors the true instructions shape rather than the
// legacy systemPrompt+taskPrompt concatenation, which omitted the L1/L2 supply layer entirely.
const personaSupplyPlaceholder = "<PERSONA_SUPPLY_HERE>";

export class ProviderPreviewError extends Error {
  // Creates a preview assembly error for unknown or non-provider surfaces.
  constructor(message: string) {
    super(message);
    this.name = "ProviderPreviewError";
  }
}

// Builds the full structured-output Responses request body for one provider surface.
export function buildProviderRequestPreview(input: {
  surfaceId: SurfaceId;
  sampleInput?: Record<string, unknown>;
  env?: Record<string, string | undefined>;
}): Record<string, unknown> {
  const surface = getToolSurface(input.surfaceId);
  if (surface === undefined || surface.runtime !== "provider") {
    throw new ProviderPreviewError(`Surface '${input.surfaceId}' is not a registered provider surface.`);
  }
  const prompt = resolveActivePrompt(input.surfaceId, input.env ?? {});
  const outputSchema = requirePreviewSchema(surface.outputSchemaId);

  return {
    model: endpointIdPlaceholder,
    store: false,
    stream: false,
    instructions: `${prompt.systemPrompt}\n\n${personaSupplyPlaceholder}\n\n${prompt.taskPrompt}`,
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: input.sampleInput === undefined ? sampleInputPlaceholder : JSON.stringify(input.sampleInput)
          }
        ]
      }
    ],
    reasoning: { effort: "medium" },
    max_output_tokens: 1024,
    text: {
      format: {
        type: "json_schema",
        name: outputSchema.schemaId.replaceAll(".", "_").replaceAll("-", "_"),
        schema: outputSchema.jsonSchema,
        strict: true
      }
    },
    preview: {
      surfaceId: surface.surfaceId,
      promptTemplateId: prompt.promptTemplateId,
      promptVersion: prompt.promptVersion,
      policyVersion: prompt.policyVersion,
      outputSchemaId: outputSchema.schemaId
    }
  };
}

// Builds the assembled system prompt plus function-tool schemas for one DeepAgent config.
export function buildDeepAgentConfigPreview(configId: string, env: Record<string, string | undefined> = {}): Record<string, unknown> {
  const config = getDeepAgentConfig(configId);
  if (config === undefined) {
    throw new ProviderPreviewError(`DeepAgent config '${configId}' is not registered.`);
  }
  const prompt = resolveConfigPrompt(config.systemPromptTemplateId, env);
  const toolSurfaceIds = config.toolAllowlist ?? config.toolSurfaceIds ?? [];
  const tools = toolSurfaceIds.map((surfaceId) => {
    const surface = getToolSurface(surfaceId);
    if (surface === undefined) {
      throw new ProviderPreviewError(`Tool surface '${surfaceId}' is not registered.`);
    }
    const inputSchema = requirePreviewSchema(surface.inputSchemaId);
    return {
      type: "function",
      name: surface.toolName,
      description: surface.description,
      parameters: inputSchema.jsonSchema,
      strict: true
    };
  });

  return {
    model: endpointIdPlaceholder,
    configId: config.configId,
    agentName: config.agentName,
    systemPrompt: prompt.systemPrompt,
    taskPrompt: prompt.taskPrompt,
    promptTemplateId: prompt.promptTemplateId,
    promptVersion: prompt.promptVersion,
    tools,
    tool_choice: "auto",
    ...(config.maxToolRounds === undefined ? {} : { maxToolRounds: config.maxToolRounds }),
    ...(config.responseSchemaId === undefined ? {} : { responseSchemaId: config.responseSchemaId })
  };
}

// Resolves a config system prompt through active bindings on its owning surface, honoring overrides.
function resolveConfigPrompt(systemPromptTemplateId: string, env: Record<string, string | undefined>): ProviderPromptTemplateEntry {
  const template = providerPromptTemplates.find((entry) => entry.promptTemplateId === systemPromptTemplateId);
  if (template === undefined) {
    throw new ProviderPreviewError(`Config prompt template '${systemPromptTemplateId}' is not registered.`);
  }
  try {
    return resolveActivePrompt(template.surfaceId, env);
  } catch {
    return template;
  }
}

// Loads a registered schema entry or raises a preview error.
function requirePreviewSchema(schemaId: string): ProviderResponseSchemaEntry {
  const schema = getProviderResponseSchema(schemaId);
  if (schema === undefined) {
    throw new ProviderPreviewError(`Schema '${schemaId}' is not registered.`);
  }

  return schema;
}
