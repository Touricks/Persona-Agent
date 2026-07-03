// Provider surface registry tests for PersonaMemory v10 prompt, schema, and tool governance.
import { describe, expect, it } from "vitest";
import {
  architectureRequiredSurfaceIds,
  deepAgentConfigs,
  deepAgentRequiredSurfaceIds,
  getProviderResponseSchema,
  isCallerAllowed,
  listProviderPromptTemplates,
  listProviderResponseSchemas,
  listToolSurfaces,
  validateProviderSurfaceRegistry,
  type JsonSchemaObject,
  type JsonSchemaValue
} from "./index";

describe("provider surface registry", () => {
  it("contains every required architecture and DeepAgent surface exactly once", () => {
    const report = validateProviderSurfaceRegistry();
    const toolSurfaceIds = listToolSurfaces().map((entry) => entry.surfaceId);

    expect(report).toEqual({ valid: true, issues: [] });
    expect(new Set(toolSurfaceIds).size).toBe(toolSurfaceIds.length);
    for (const surfaceId of [...architectureRequiredSurfaceIds, ...deepAgentRequiredSurfaceIds]) {
      expect(toolSurfaceIds).toContain(surfaceId);
    }
  });

  it("keeps prompt and schema references repository controlled", () => {
    const promptIds = new Set(listProviderPromptTemplates().map((entry) => entry.promptTemplateId));
    const schemaIds = new Set(listProviderResponseSchemas().map((entry) => entry.schemaId));

    for (const surface of listToolSurfaces()) {
      expect(schemaIds.has(surface.inputSchemaId)).toBe(true);
      expect(schemaIds.has(surface.outputSchemaId)).toBe(true);
      if (surface.promptTemplateId !== undefined) {
        expect(promptIds.has(surface.promptTemplateId)).toBe(true);
      }
    }

    for (const config of deepAgentConfigs) {
      expect(promptIds.has(config.systemPromptTemplateId)).toBe(true);
      if (config.responseSchemaId !== undefined) {
        expect(schemaIds.has(config.responseSchemaId)).toBe(true);
      }
      for (const surfaceId of config.toolSurfaceIds ?? config.toolAllowlist ?? []) {
        expect(listToolSurfaces().some((entry) => entry.surfaceId === surfaceId)).toBe(true);
      }
    }
  });

  it("does not expose workflow-control surfaces to ordinary Persona Chat", () => {
    const workflowSurfaces = listToolSurfaces().filter((entry) => entry.dbWritePermission === "workflow_control");

    expect(workflowSurfaces.length).toBeGreaterThan(0);
    for (const surface of workflowSurfaces) {
      expect(isCallerAllowed(surface.surfaceId, "persona_chat")).toBe(false);
    }
  });

  it("locks reply status outside the final reply provider schema", () => {
    const finalReplySchema = getProviderResponseSchema("schema.persona.reply.generate.output.v1");
    const properties = schemaProperties(finalReplySchema?.jsonSchema);

    expect(finalReplySchema?.modelFacing).toBe(true);
    expect(Object.keys(properties).sort()).toEqual(["messageText", "optionalActionHint"]);
    expect(properties).not.toHaveProperty("replyStatus");
  });

  it("uses closed JSON schema objects for every model-facing surface", () => {
    const modelFacingSchemas = listProviderResponseSchemas().filter((entry) => entry.modelFacing);
    const openObjectIssues = modelFacingSchemas.flatMap((entry) => collectOpenObjectPaths(entry.jsonSchema, entry.schemaId));

    expect(modelFacingSchemas.map((entry) => entry.schemaId).sort()).toEqual([
      "schema.persona.reply.generate.input.v1",
      "schema.persona.reply.generate.input.v2",
      "schema.persona.reply.generate.output.v1",
      "schema.persona.reply_signals.emit.input.v1",
      "schema.profile.extract.signal.output.v1"
    ]);
    expect(openObjectIssues).toEqual([]);
  });

  it("exposes exactly five read-tool surfaces to Persona Chat including chat history", () => {
    const personaChatReadSurfaces = listToolSurfaces()
      .filter((entry) => entry.runtime === "read_tool" && entry.allowedCallers.includes("persona_chat"))
      .map((entry) => entry.surfaceId)
      .sort();

    expect(personaChatReadSurfaces).toEqual([
      "persona.chat_history.read.v1",
      "profile.read.relationship_block.v1",
      "profile.read.role_block.v1",
      "profile.read.topic_block.v1",
      "profile.read.workspace_roles.v1"
    ]);
  });

  it("defines the Persona Chat orchestrator allowlist as read tools plus reply signals", () => {
    const personaConfig = deepAgentConfigs.find((entry) => entry.configId === "deepagent.persona_chat_orchestrator.v1");
    const surfacesById = new Map(listToolSurfaces().map((entry) => [entry.surfaceId, entry]));

    expect(personaConfig).toMatchObject({
      systemPromptTemplateId: "prompt.persona.chat_agent.system.v1",
      maxToolRounds: 6,
      checkpointMode: "trace_only",
      runtime: "fixed",
      recentHistoryTurnsInjected: 10
    });
    expect([...(personaConfig?.toolAllowlist ?? [])].sort()).toEqual([
      "persona.chat_history.read.v1",
      "persona.reply_signals.emit.v1",
      "profile.read.relationship_block.v1",
      "profile.read.role_block.v1",
      "profile.read.topic_block.v1",
      "profile.read.workspace_roles.v1"
    ]);
    for (const surfaceId of personaConfig?.toolAllowlist ?? []) {
      expect(surfacesById.get(surfaceId)?.description).toEqual(expect.any(String));
      expect(surfacesById.get(surfaceId)?.description.length).toBeGreaterThan(40);
    }
  });

  it("does not contain mutable external prompt tags or private example refs", () => {
    const mutablePattern = /\b(latest|prod|production|external:|provider-console|prompt-hub)\b/i;

    for (const prompt of listProviderPromptTemplates()) {
      expect(prompt.promptTemplateId).not.toMatch(mutablePattern);
      expect(prompt.promptVersion).not.toMatch(mutablePattern);
      expect(prompt.exampleRefs.every((exampleRef) => exampleRef.startsWith("synthetic."))).toBe(true);
    }
  });
});

// Returns object-schema properties from a registry JSON schema.
function schemaProperties(schema: JsonSchemaObject | undefined): Record<string, JsonSchemaValue> {
  const properties = schema?.properties;
  if (typeof properties === "object" && properties !== null && !Array.isArray(properties)) {
    return properties as Record<string, JsonSchemaValue>;
  }

  return {};
}

// Recursively collects model-facing object schemas that are not closed.
function collectOpenObjectPaths(schema: JsonSchemaObject, path: string): string[] {
  const issues: string[] = [];
  if (schema.type === "object" && schema.additionalProperties !== false) {
    issues.push(path);
  }

  const properties = schemaProperties(schema);
  for (const [propertyName, propertySchema] of Object.entries(properties)) {
    if (isJsonSchemaObject(propertySchema)) {
      issues.push(...collectOpenObjectPaths(propertySchema, `${path}.${propertyName}`));
    }
  }

  if (isJsonSchemaObject(schema.items)) {
    issues.push(...collectOpenObjectPaths(schema.items, `${path}[]`));
  }

  return issues;
}

// Narrows recursive JSON schema values to object schemas.
function isJsonSchemaObject(value: JsonSchemaValue | undefined): value is JsonSchemaObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
