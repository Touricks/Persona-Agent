// Registry lookups and startup validation over the assembled prompt, schema, tool, and config tables.
import { defaultActivePromptBindings } from "./active-versions";
import { deepAgentConfigs } from "./configs/index";
import { providerPromptTemplates } from "./prompts/index";
import { providerResponseSchemas } from "./schemas/index";
import { toolSurfaces } from "./tools/index";
import {
  architectureRequiredSurfaceIds,
  deepAgentRequiredSurfaceIds,
  type CallerContext,
  type DeepAgentConfigEntry,
  type ProviderPromptTemplateEntry,
  type ProviderResponseSchemaEntry,
  type SurfaceId,
  type ToolSurfaceEntry
} from "./types";

// Returns all registered provider prompt templates.
export function listProviderPromptTemplates(): readonly ProviderPromptTemplateEntry[] {
  return providerPromptTemplates;
}

// Returns the provider prompt template for a stable prompt id.
export function getProviderPromptTemplate(promptTemplateId: string): ProviderPromptTemplateEntry | undefined {
  return providerPromptTemplates.find((entry) => entry.promptTemplateId === promptTemplateId);
}

// Returns all registered surface schemas.
export function listProviderResponseSchemas(): readonly ProviderResponseSchemaEntry[] {
  return providerResponseSchemas;
}

// Returns a registered schema entry by stable schema id.
export function getProviderResponseSchema(schemaId: string): ProviderResponseSchemaEntry | undefined {
  return providerResponseSchemas.find((entry) => entry.schemaId === schemaId);
}

// Returns all registered tool surfaces.
export function listToolSurfaces(): readonly ToolSurfaceEntry[] {
  return toolSurfaces;
}

// Returns a registered tool surface by stable surface id.
export function getToolSurface(surfaceId: SurfaceId): ToolSurfaceEntry | undefined {
  return toolSurfaces.find((entry) => entry.surfaceId === surfaceId);
}

// Returns all registered DeepAgent configs.
export function listDeepAgentConfigs(): readonly DeepAgentConfigEntry[] {
  return deepAgentConfigs;
}

// Returns a registered DeepAgent config by stable config id.
export function getDeepAgentConfig(configId: string): DeepAgentConfigEntry | undefined {
  return deepAgentConfigs.find((entry) => entry.configId === configId);
}

// Checks whether a caller context is allowed to use a surface.
export function isCallerAllowed(surfaceId: SurfaceId, caller: CallerContext): boolean {
  return getToolSurface(surfaceId)?.allowedCallers.includes(caller) ?? false;
}

// Returns a registry validation report suitable for startup checks and tests.
export function validateProviderSurfaceRegistry(): { valid: boolean; issues: string[] } {
  const issues = [
    ...findDuplicateValues(toolSurfaces.map((entry) => entry.surfaceId)).map((surfaceId) => `Duplicate surface id: ${surfaceId}`),
    ...findMissingSurfaces(architectureRequiredSurfaceIds),
    ...findMissingSurfaces(deepAgentRequiredSurfaceIds),
    ...findMissingPromptRefs(),
    ...findMissingSchemaRefs(),
    ...findMutablePromptReferences(),
    ...findWorkflowChatLeaks(),
    ...findAgentLoopWorkflowLeaks(),
    ...findFinalReplyStatusLeaks(),
    ...findBrokenActivePromptBindings()
  ];

  return { valid: issues.length === 0, issues };
}

// Finds duplicate string values while preserving the duplicate value once.
function findDuplicateValues(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const value of values) {
    if (seen.has(value)) {
      duplicates.add(value);
    }
    seen.add(value);
  }

  return [...duplicates].sort();
}

// Finds required surface ids missing from the active tool registry.
function findMissingSurfaces(requiredSurfaceIds: readonly SurfaceId[]): string[] {
  const registered = new Set(toolSurfaces.map((entry) => entry.surfaceId));
  return requiredSurfaceIds
    .filter((surfaceId) => !registered.has(surfaceId))
    .map((surfaceId) => `Missing required surface id: ${surfaceId}`);
}

// Finds prompt template references that do not resolve inside this repository.
function findMissingPromptRefs(): string[] {
  const promptIds = new Set<string>(providerPromptTemplates.map((entry) => entry.promptTemplateId));
  const toolIssues = toolSurfaces
    .filter((entry) => entry.promptTemplateId !== undefined && !promptIds.has(entry.promptTemplateId))
    .map((entry) => `Missing prompt template for surface: ${entry.surfaceId}`);
  const configIssues = deepAgentConfigs
    .filter((entry) => !promptIds.has(entry.systemPromptTemplateId))
    .map((entry) => `Missing config prompt template: ${entry.configId}`);

  return [...toolIssues, ...configIssues];
}

// Finds schema references that do not resolve inside this repository.
function findMissingSchemaRefs(): string[] {
  const schemaIds = new Set<string>(providerResponseSchemas.map((entry) => entry.schemaId));
  const toolIssues = toolSurfaces
    .flatMap((entry) => [entry.inputSchemaId, entry.outputSchemaId].map((schemaId) => ({ surfaceId: entry.surfaceId, schemaId })))
    .filter((entry) => !schemaIds.has(entry.schemaId))
    .map((entry) => `Missing schema ${entry.schemaId} for surface: ${entry.surfaceId}`);
  const configIssues = deepAgentConfigs
    .filter((entry) => entry.responseSchemaId !== undefined && !schemaIds.has(entry.responseSchemaId))
    .map((entry) => `Missing config response schema: ${entry.configId}`);

  return [...toolIssues, ...configIssues];
}

// Finds mutable external prompt references forbidden by the registry policy.
function findMutablePromptReferences(): string[] {
  const promptIssues = providerPromptTemplates
    .filter((entry) => mutablePromptReferencePattern.test(entry.promptTemplateId) || mutablePromptReferencePattern.test(entry.promptVersion))
    .map((entry) => `Mutable prompt reference: ${entry.promptTemplateId}`);
  const configIssues = deepAgentConfigs
    .filter((entry) => mutablePromptReferencePattern.test(entry.systemPromptTemplateId))
    .map((entry) => `Mutable config prompt reference: ${entry.configId}`);

  return [...promptIssues, ...configIssues];
}

// Finds workflow-control surfaces accidentally exposed to ordinary Persona Chat.
function findWorkflowChatLeaks(): string[] {
  return toolSurfaces
    .filter((entry) => entry.dbWritePermission === "workflow_control" && entry.allowedCallers.includes("persona_chat"))
    .map((entry) => `Workflow surface exposed to persona_chat: ${entry.surfaceId}`);
}

// Finds workflow-control surfaces inside any deepagent config toolAllowlist (the B5 build-caller
// symmetric gate). The assertion is config-scoped, NOT caller-scoped: workflow_control surfaces
// legitimately list profile_build_workflow as a caller because the DETERMINISTIC worker handler
// drives them — only model-facing agent-loop allowlists must never contain them (ADR-013).
function findAgentLoopWorkflowLeaks(): string[] {
  const workflowControlSurfaceIds = new Set(
    toolSurfaces.filter((entry) => entry.dbWritePermission === "workflow_control").map((entry) => entry.surfaceId)
  );
  return deepAgentConfigs
    .flatMap((config) => (config.toolAllowlist ?? []).map((surfaceId) => ({ configId: config.configId, surfaceId })))
    .filter((entry) => workflowControlSurfaceIds.has(entry.surfaceId))
    .map((entry) => `Workflow-control surface in agent loop allowlist ${entry.configId}: ${entry.surfaceId}`);
}

// Finds final reply schemas that allow reply status to be model-authored.
function findFinalReplyStatusLeaks(): string[] {
  const finalReplySchema = getProviderResponseSchema("schema.persona.reply.generate.output.v1");
  const properties = finalReplySchema?.jsonSchema.properties;
  if (typeof properties === "object" && properties !== null && !Array.isArray(properties) && "replyStatus" in properties) {
    return ["Final reply schema contains replyStatus"];
  }

  return [];
}

// Finds default active-prompt bindings that do not resolve to a registered same-surface template.
function findBrokenActivePromptBindings(): string[] {
  const issues: string[] = [];
  for (const binding of defaultActivePromptBindings) {
    const template = providerPromptTemplates.find((entry) => entry.promptTemplateId === binding.promptTemplateId);
    if (template === undefined || template.surfaceId !== binding.surfaceId) {
      issues.push(`Broken active prompt binding for surface: ${binding.surfaceId}`);
      continue;
    }
    if (mutablePromptReferencePattern.test(binding.promptTemplateId) || (binding.inputSchemaId !== undefined && mutablePromptReferencePattern.test(binding.inputSchemaId))) {
      issues.push(`Mutable active prompt binding for surface: ${binding.surfaceId}`);
      continue;
    }
    if (binding.inputSchemaId !== undefined && !providerResponseSchemas.some((entry) => entry.schemaId === binding.inputSchemaId)) {
      issues.push(`Missing bound input schema for surface: ${binding.surfaceId}`);
    }
  }

  return issues;
}

export const mutablePromptReferencePattern = /\b(latest|prod|production|external:|provider-console|prompt-hub)\b/i;
