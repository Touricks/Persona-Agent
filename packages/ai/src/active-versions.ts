// Active prompt version bindings with strict AI_PROMPT_OVERRIDES switching between registered immutable templates.
import { providerPromptTemplates } from "./prompts/index";
import { surfaceIds, type ProviderPromptTemplateEntry, type SurfaceId } from "./types";

export const promptOverridesEnvKey = "AI_PROMPT_OVERRIDES";

export type ActivePromptBinding = Readonly<{
  surfaceId: SurfaceId;
  promptTemplateId: string;
  inputSchemaId?: string;
}>;

export class ActivePromptResolutionError extends Error {
  // Creates an active prompt resolution error that should fail startup fast.
  constructor(message: string) {
    super(message);
    this.name = "ActivePromptResolutionError";
  }
}

export const defaultActivePromptBindings: readonly ActivePromptBinding[] = [
  { surfaceId: "profile.extract.section_signals.emit.v1", promptTemplateId: "prompt.profile.extract.section.v2" },
  { surfaceId: "profile.merge.patch.v1", promptTemplateId: "prompt.profile.merge.patch.v3" },
  { surfaceId: "persona.reply.generate.v1", promptTemplateId: "prompt.persona.reply.generate.v4", inputSchemaId: "schema.persona.reply.generate.input.v3" },
  { surfaceId: "persona.reply_signals.emit.v1", promptTemplateId: "prompt.persona.chat_agent.system.v2" },
  {
    surfaceId: "persona.chat_session.summarize.v1",
    promptTemplateId: "prompt.persona.chat_session.summarize.v1",
    inputSchemaId: "schema.persona.chat_session.summarize.input.v1"
  }
];

// E3 Voice-Core: the orchestrator now always sends personaIdentity, so BOTH the v3 rollback arm and
// the v4 default pair the input.v3 shape — the trace inputSchemaId must describe the actual request.
const templateInputSchemaPairs: Readonly<Record<string, string>> = {
  "prompt.persona.reply.generate.v1": "schema.persona.reply.generate.input.v1",
  "prompt.persona.reply.generate.v2": "schema.persona.reply.generate.input.v3",
  "prompt.persona.reply.generate.v3": "schema.persona.reply.generate.input.v3",
  "prompt.persona.reply.generate.v4": "schema.persona.reply.generate.input.v3",
  "prompt.persona.chat_session.summarize.v1": "schema.persona.chat_session.summarize.input.v1"
};

// Retired prompt templates: kept registered for historical-trace explainability and as immutable
// artifacts, but no longer activatable. AI_PROMPT_OVERRIDES that names any of these fails fast — env
// residue must never silently re-activate a superseded contract for the whole fleet.
// - Persona reply (087 §8): v4 is the default and v3 is the sole rollback arm; v1 (once referenced by
//   persona-chat-tools metadata) and v2 (a former rollback fixture) are retired.
// - Profile extract section (095): v2 is the default (de-scenario role_profile/dialogue_style
//   guidance); v1 is retired so scene-bound-behaviour-as-trait guidance can never be re-activated.
export const retiredPromptTemplateIds: ReadonlySet<string> = new Set<string>([
  "prompt.persona.reply.generate.v1",
  "prompt.persona.reply.generate.v2",
  "prompt.profile.extract.section.v1"
]);

const mutableOverridePattern = /\b(latest|prod|production|external:|provider-console|prompt-hub)\b/i;

// Resolves the active prompt binding for a surface, honoring strict env overrides.
export function resolveActivePromptBinding(
  surfaceId: SurfaceId,
  env: Record<string, string | undefined> = process.env
): ActivePromptBinding {
  const defaultBinding = defaultActivePromptBindings.find((binding) => binding.surfaceId === surfaceId);
  if (defaultBinding === undefined) {
    throw new ActivePromptResolutionError(`Surface '${surfaceId}' has no registered active prompt binding.`);
  }

  const overrides = parsePromptOverrides(env[promptOverridesEnvKey]);
  const overrideTemplateId = overrides.get(surfaceId);
  if (overrideTemplateId === undefined) {
    return defaultBinding;
  }

  const template = requireRegisteredTemplate(surfaceId, overrideTemplateId);
  const pairedInputSchemaId = templateInputSchemaPairs[template.promptTemplateId];
  return {
    surfaceId,
    promptTemplateId: template.promptTemplateId,
    ...(pairedInputSchemaId === undefined
      ? defaultBinding.inputSchemaId === undefined
        ? {}
        : { inputSchemaId: defaultBinding.inputSchemaId }
      : { inputSchemaId: pairedInputSchemaId })
  };
}

// Resolves the active prompt template entry for a surface, honoring strict env overrides.
export function resolveActivePrompt(
  surfaceId: SurfaceId,
  env: Record<string, string | undefined> = process.env
): ProviderPromptTemplateEntry {
  const binding = resolveActivePromptBinding(surfaceId, env);
  return requireRegisteredTemplate(surfaceId, binding.promptTemplateId);
}

// Parses the AI_PROMPT_OVERRIDES pair list with strict validation of every entry.
function parsePromptOverrides(rawValue: string | undefined): Map<SurfaceId, string> {
  const overrides = new Map<SurfaceId, string>();
  if (rawValue === undefined || rawValue.trim().length === 0) {
    return overrides;
  }

  for (const rawPair of rawValue.split(",")) {
    const pair = rawPair.trim();
    if (pair.length === 0) {
      continue;
    }
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex <= 0 || separatorIndex === pair.length - 1) {
      throw new ActivePromptResolutionError(`Invalid ${promptOverridesEnvKey} pair '${pair}'. Expected surfaceId=promptTemplateId.`);
    }
    const surfaceId = pair.slice(0, separatorIndex).trim();
    const promptTemplateId = pair.slice(separatorIndex + 1).trim();
    if (!isKnownSurfaceId(surfaceId)) {
      throw new ActivePromptResolutionError(`Unknown surface id '${surfaceId}' in ${promptOverridesEnvKey}.`);
    }
    if (mutableOverridePattern.test(promptTemplateId)) {
      throw new ActivePromptResolutionError(`Mutable prompt reference '${promptTemplateId}' is not allowed in ${promptOverridesEnvKey}.`);
    }
    if (retiredPromptTemplateIds.has(promptTemplateId)) {
      throw new ActivePromptResolutionError(`Retired prompt template '${promptTemplateId}' cannot be activated through ${promptOverridesEnvKey}.`);
    }
    overrides.set(surfaceId, promptTemplateId);
  }

  return overrides;
}

// Loads a registered template and verifies it belongs to the requested surface.
function requireRegisteredTemplate(surfaceId: SurfaceId, promptTemplateId: string): ProviderPromptTemplateEntry {
  const template = providerPromptTemplates.find((entry) => entry.promptTemplateId === promptTemplateId);
  if (template === undefined) {
    throw new ActivePromptResolutionError(`Prompt template '${promptTemplateId}' is not registered.`);
  }
  if (template.surfaceId !== surfaceId) {
    throw new ActivePromptResolutionError(
      `Prompt template '${promptTemplateId}' belongs to surface '${template.surfaceId}', not '${surfaceId}'.`
    );
  }

  return template;
}

// Narrows arbitrary strings to registered surface ids.
function isKnownSurfaceId(value: string): value is SurfaceId {
  return (surfaceIds as readonly string[]).includes(value);
}
