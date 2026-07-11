// Provider surface registry tests for PersonaMemory v10 prompt, schema, and tool governance.
import { describe, expect, it } from "vitest";
import {
  architectureRequiredSurfaceIds,
  deepAgentConfigs,
  deepAgentRequiredSurfaceIds,
  getDeepAgentConfig,
  getProviderResponseSchema,
  getToolSurface,
  isCallerAllowed,
  listDeepAgentConfigs,
  listProviderPromptTemplates,
  listProviderResponseSchemas,
  listToolSurfaces,
  profileCandidateRejectionReasons,
  rejectionRemediationTable,
  resolveActivePromptBinding,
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

  it("keeps every deepagent loop allowlist free of workflow-control surfaces (build-caller symmetric gate)", () => {
    const workflowControlIds = new Set(
      listToolSurfaces()
        .filter((entry) => entry.dbWritePermission === "workflow_control")
        .map((entry) => entry.surfaceId)
    );
    const configsWithAllowlist = listDeepAgentConfigs().filter((config) => (config.toolAllowlist ?? []).length > 0);

    expect(configsWithAllowlist.length).toBeGreaterThan(1);
    for (const config of configsWithAllowlist) {
      for (const surfaceId of config.toolAllowlist ?? []) {
        expect(workflowControlIds.has(surfaceId), `${config.configId} leaks ${surfaceId}`).toBe(false);
      }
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
      "schema.persona.chat_session.summarize.input.v1",
      "schema.persona.chat_session.summarize.output.v1",
      "schema.persona.reply.generate.input.v1",
      "schema.persona.reply.generate.input.v2",
      "schema.persona.reply.generate.input.v3",
      "schema.persona.reply.generate.output.v1",
      "schema.persona.reply_signals.emit.input.v1",
      "schema.profile.extract.section_signals.emit.input.v1",
      "schema.profile.extract.verify.dryrun.input.v1",
      "schema.profile.merge.decision.output.v2"
    ]);
    expect(openObjectIssues).toEqual([]);
  });

  it("exposes exactly six read-tool surfaces to Persona Chat (ADR-017 tool surface v2)", () => {
    const personaChatReadSurfaces = listToolSurfaces()
      .filter((entry) => entry.runtime === "read_tool" && entry.allowedCallers.includes("persona_chat"))
      .map((entry) => entry.surfaceId)
      .sort();

    expect(personaChatReadSurfaces).toEqual([
      "persona.chat_messages.read.v1",
      "persona.chat_sessions.list.v1",
      "profile.read.workspace_roles.v1",
      "profile.search.decision_memory.v1",
      "profile.search.relationship_memory.v1",
      "profile.search.topic_memory.v1"
    ]);
  });

  it("registers the chat session summarize surface as a provider trace-only face scoped to agent chat import (E5-1)", () => {
    const surface = getToolSurface("persona.chat_session.summarize.v1");
    const binding = resolveActivePromptBinding("persona.chat_session.summarize.v1", {});

    expect(surface?.toolName).toBe("summarize_chat_session");
    expect(surface?.runtime).toBe("provider");
    expect(surface?.runtime).not.toBe("read_tool");
    expect(surface?.dbWritePermission).toBe("trace_only");
    expect(surface?.allowedCallers).toContain("agent_chat_import");
    expect(isCallerAllowed("persona.chat_session.summarize.v1", "agent_chat_import")).toBe(true);
    expect(isCallerAllowed("persona.chat_session.summarize.v1", "persona_chat")).toBe(false);
    expect(surface?.promptTemplateId).toBe("prompt.persona.chat_session.summarize.v1");
    expect(surface?.description.length ?? 0).toBeGreaterThan(40);
    expect(binding.promptTemplateId).toBe("prompt.persona.chat_session.summarize.v1");
    expect(binding.inputSchemaId).toBe("schema.persona.chat_session.summarize.input.v1");
  });

  it("defines the Persona Chat orchestrator allowlist as read tools plus reply signals", () => {
    const personaConfig = deepAgentConfigs.find((entry) => entry.configId === "deepagent.persona_chat_orchestrator.v2");
    const surfacesById = new Map(listToolSurfaces().map((entry) => [entry.surfaceId, entry]));

    expect(personaConfig).toMatchObject({
      systemPromptTemplateId: "prompt.persona.chat_agent.system.v2",
      maxToolRounds: 6,
      checkpointMode: "trace_only",
      runtime: "fixed",
      recentHistoryTurnsInjected: 10
    });
    expect([...(personaConfig?.toolAllowlist ?? [])].sort()).toEqual([
      "persona.chat_messages.read.v1",
      "persona.chat_sessions.list.v1",
      "persona.reply_signals.emit.v1",
      "profile.read.workspace_roles.v1",
      "profile.search.decision_memory.v1",
      "profile.search.relationship_memory.v1",
      "profile.search.topic_memory.v1"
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

  it("registers the three per-section extraction surfaces with the required posture", () => {
    const surfacesById = new Map(listToolSurfaces().map((entry) => [entry.surfaceId, entry]));
    const schemaIds = new Set(listProviderResponseSchemas().map((entry) => entry.schemaId));
    const expectations = [
      { surfaceId: "profile.extract.messages.read.v1", toolName: "read_source_messages", runtime: "read_tool", dbWritePermission: "none" },
      { surfaceId: "profile.extract.verify.dryrun.v1", toolName: "verify_section_candidates_dryrun", runtime: "policy_tool", dbWritePermission: "none" },
      { surfaceId: "profile.extract.section_signals.emit.v1", toolName: "emit_profile_section_signals", runtime: "policy_tool", dbWritePermission: "trace_only" }
    ] as const;

    for (const expected of expectations) {
      const surface = surfacesById.get(expected.surfaceId);
      expect(surface?.toolName).toBe(expected.toolName);
      expect(surface?.runtime).toBe(expected.runtime);
      expect(surface?.dbWritePermission).toBe(expected.dbWritePermission);
      expect(surface?.allowedCallers).toContain("profile_build_workflow");
      expect(isCallerAllowed(expected.surfaceId, "persona_chat")).toBe(false);
      expect(schemaIds.has(surface?.inputSchemaId ?? "")).toBe(true);
      expect(schemaIds.has(surface?.outputSchemaId ?? "")).toBe(true);
    }
  });

  it("embeds the dry-run non-final semantics and remediation classes in the verify tool description", () => {
    const dryrun = getToolSurface("profile.extract.verify.dryrun.v1");

    expect(dryrun?.description).toMatch(/not a final guarantee/i);
    expect(dryrun?.description).toContain("quote_mismatch");
    expect(dryrun?.description).toContain("speaker_binding_missing");
    expect(dryrun?.description.length ?? 0).toBeGreaterThan(120);
  });

  it("scopes the profile extraction agent config to dry-run and emit, excluding the read escape hatch", () => {
    const config = getDeepAgentConfig("deepagent.profile_extraction_agent.v1");
    const surfacesById = new Map(listToolSurfaces().map((entry) => [entry.surfaceId, entry]));

    expect(config).toMatchObject({
      agentName: "ProfileExtractionAgent",
      systemPromptTemplateId: "prompt.profile.extract.section.v2",
      maxToolRounds: 8,
      runtime: "fixed",
      checkpointMode: "trace_only",
      memoryBackendMode: "postgres_product_truth"
    });
    expect([...(config?.toolAllowlist ?? [])].sort()).toEqual([
      "profile.extract.section_signals.emit.v1",
      "profile.extract.verify.dryrun.v1"
    ]);
    expect(config?.toolAllowlist).not.toContain("profile.extract.messages.read.v1");
    for (const surfaceId of config?.toolAllowlist ?? []) {
      expect(surfacesById.has(surfaceId)).toBe(true);
    }
    expect(Object.keys(config?.sectionBudgets ?? {}).sort()).toEqual([
      "decision_action",
      "dialogue_style",
      "relationship_memory",
      "role_profile",
      "topic_memory"
    ]);
    const template = listProviderPromptTemplates().find((entry) => entry.promptTemplateId === config?.systemPromptTemplateId);
    expect(template?.surfaceId).toBe("profile.extract.section_signals.emit.v1");
  });

  it("covers every rejection reason in the remediation table with the correct fixability classes", () => {
    expect(new Set(Object.keys(rejectionRemediationTable))).toEqual(new Set(profileCandidateRejectionReasons));
    expect(profileCandidateRejectionReasons.length).toBe(11);

    const fixable = profileCandidateRejectionReasons.filter((reason) => rejectionRemediationTable[reason].modelFixable);
    const notFixable = profileCandidateRejectionReasons.filter((reason) => !rejectionRemediationTable[reason].modelFixable);
    expect([...fixable].sort()).toEqual(["message_outside_build_scope", "no_valid_evidence", "quote_mismatch", "unsupported_numeric_or_frequency_claim"]);
    expect([...notFixable].sort()).toEqual([
      "context_role_only_counterpart",
      "other_role_excluded",
      "speaker_binding_missing",
      "synthetic_speech_excluded",
      "target_role_mismatch",
      "target_role_not_target",
      "target_role_unresolved"
    ]);
    for (const reason of profileCandidateRejectionReasons) {
      const row = rejectionRemediationTable[reason];
      expect(row.definition.length).toBeGreaterThan(10);
      expect(row.commonMisread.length).toBeGreaterThan(10);
      expect(row.remediation.length).toBeGreaterThan(10);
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
