import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  compileProviderPromptInstructions,
  getPersonaGroundedAnswerSurface,
  getProviderSurfaceEntry,
  getWindowExtractionSurface,
  providerJsonSchemas,
  providerPromptTemplates,
  providerSurfaceRegistry,
  type ProviderCallId,
  type ProviderSurfaceRegistryEntry
} from "@persona-agent/provider-surface";

const expectedSurfaceIds: ProviderCallId[] = [
  "window_extraction.core",
  "window_extraction.dialogue",
  "window_extraction.decision",
  "window_extraction.relationship",
  "window_extraction.topic",
  "persona_grounded_answer"
];

describe("provider surface registry", () => {
  it("registers every current provider-backed runtime surface", () => {
    expect(providerSurfaceRegistry.map((entry) => entry.id)).toEqual(expectedSurfaceIds);

    for (const entry of providerSurfaceRegistry) {
      expect(entry).toMatchObject({
        status: "active",
        consumer: expect.stringContaining("packages/ai/src/v8/"),
        runtimeParserRef: expect.stringContaining("@persona-agent/contracts/")
      });
      expect(entry.promptTemplateId.length).toBeGreaterThan(0);
      expect(entry.jsonSchemaId.length).toBeGreaterThan(0);
      expect(entry.schemaName.length).toBeGreaterThan(0);
      expect(entry.schemaVersion.length).toBeGreaterThan(0);
      expect(entry.policyVersion.length).toBeGreaterThan(0);
      expect(providerPromptTemplates[entry.promptTemplateId]).toBeDefined();
      expect(providerJsonSchemas[entry.jsonSchemaId]).toBeDefined();
    }
  });

  it("exposes strict provider JSON schemas for all registry entries", () => {
    for (const entry of providerSurfaceRegistry) {
      const definition = providerJsonSchemas[entry.jsonSchemaId];
      expect(definition.schemaName).toBe(entry.schemaName);
      expect(definition.schemaVersion).toBe(entry.schemaVersion);
      expect(definition.runtimeParserRef).toBe(entry.runtimeParserRef);
      expect(definition.jsonSchema).toMatchObject({
        type: "object",
        additionalProperties: false
      });
      expect(allObjectSchemasAreClosed(definition.jsonSchema)).toEqual([]);
    }
  });

  it("requires messageId and quote on evidence pointers and keeps observations narrow", () => {
    for (const entry of providerSurfaceRegistry.filter((surface) => surface.id.startsWith("window_extraction."))) {
      const schemaText = JSON.stringify(providerJsonSchemas[entry.jsonSchemaId].jsonSchema);
      expect(schemaText).toContain('"messageId"');
      expect(schemaText).toContain('"quote"');
      expect(schemaText).toContain('"claim"');
      expect(schemaText).toContain('"evidence"');
      expect(schemaText).not.toContain('"confidence"');
      expect(schemaText).not.toContain('"stability"');
      expect(schemaText).not.toContain('"timeScope"');
      expect(schemaText).not.toContain('"subjectPersonId"');
    }
  });

  it("looks up surfaces through public getters", () => {
    expect(getProviderSurfaceEntry("window_extraction.core")).toEqual(surface("window_extraction.core"));
    expect(getWindowExtractionSurface("dialogue")).toEqual(surface("window_extraction.dialogue"));
    expect(getPersonaGroundedAnswerSurface()).toEqual(surface("persona_grounded_answer"));
  });

  it("keeps runtime parser references in contracts without importing runtime parser packages", () => {
    for (const entry of providerSurfaceRegistry) {
      expect(entry.runtimeParserRef).toMatch(/^@persona-agent\/contracts\//);
    }

    const registrySource = readFileSync("packages/provider-surface/src/registry.ts", "utf8");
    expect(registrySource).not.toContain("@persona-agent/contracts");
    expect(registrySource).not.toContain("../contracts");
    expect(registrySource).not.toContain("@persona-agent/ai");
    expect(registrySource).not.toContain("@persona-agent/db");
    expect(registrySource).not.toContain("@persona-agent/ui");
    expect(registrySource).not.toContain("apps/");
  });

  it("keeps provider surface package naming out of generic shared imports", () => {
    const sources = [
      readFileSync("tsconfig.json", "utf8"),
      readFileSync("tsconfig.base.json", "utf8"),
      readFileSync("vitest.config.ts", "utf8"),
      readFileSync("packages/ai/package.json", "utf8"),
      readFileSync("packages/ai/src/v8/window-extraction.ts", "utf8"),
      readFileSync("packages/ai/src/v8/persona-answer.ts", "utf8")
    ].join("\n");

    expect(sources).toContain("@persona-agent/provider-surface");
    expect(sources).toContain("packages/provider-surface");
    expect(sources).not.toContain(`@persona-agent/${"shared"}`);
    expect(sources).not.toContain(`packages/${"shared"}`);
  });

  it("exposes five-part prompt artifacts with schema semantics and examples", () => {
    for (const entry of providerSurfaceRegistry) {
      const prompt = providerPromptTemplates[entry.promptTemplateId];
      const schema = providerJsonSchemas[entry.jsonSchemaId];

      expect(prompt.maintainer).toEqual({
        purpose: expect.any(String),
        driftRisks: expect.any(Array)
      });
      expect(prompt.maintainer.purpose.length).toBeGreaterThan(20);
      expect(prompt.maintainer.driftRisks.length).toBeGreaterThan(0);

      expect(prompt.modelFacingPrompt).toMatchObject({
        roleAndHighLevelTask: expect.any(String),
        dynamicOrRetrievedContent: expect.any(String),
        detailedTaskInstructions: expect.any(Array),
        examples: expect.any(Array),
        repeatCriticalInstructions: {
          jsonSchema: schema.jsonSchema,
          fieldSemantics: expect.any(Array),
          criticalRules: expect.any(Array)
        }
      });
      expect(prompt.modelFacingPrompt.examples.length).toBeGreaterThan(0);
      expect(prompt.modelFacingPrompt.detailedTaskInstructions.length).toBeGreaterThan(2);
      expect(prompt.modelFacingPrompt.repeatCriticalInstructions.criticalRules.length).toBeGreaterThan(2);

      for (const example of prompt.modelFacingPrompt.examples) {
        expect(example.label).toContain("Synthetic");
        expect(example.input.length).toBeGreaterThan(20);
        expect(() => JSON.parse(example.output)).not.toThrow();
        const exampleOutput = JSON.stringify(JSON.parse(example.output));
        expect(exampleOutput).not.toContain("confidence");
        expect(exampleOutput).not.toContain("stability");
        expect(exampleOutput).not.toContain("timeScope");
        expect(exampleOutput).not.toContain("subjectPersonId");
        expect(exampleOutput).not.toContain('"dimension"');
      }

      const semantics = prompt.modelFacingPrompt.repeatCriticalInstructions.fieldSemantics.join("\n");
      const expectedTerms = entry.id === "persona_grounded_answer"
        ? ["answer", "boundaryNotes"]
        : ["status", "missingContext", "claim", "evidence", "messageId", "quote", "counterEvidence", "scopeHints"];
      for (const term of expectedTerms) {
        expect(semantics).toContain(term);
      }
    }
  });

  it("compiles only model-facing prompt content into provider instructions", () => {
    for (const entry of providerSurfaceRegistry) {
      const prompt = providerPromptTemplates[entry.promptTemplateId];
      const compiled = compileProviderPromptInstructions(prompt);

      expect(compiled).toContain("1. Role And High-Level Task");
      expect(compiled).toContain("2. Dynamic / Retrieved Content");
      expect(compiled).toContain("3. Detailed Task Instructions");
      expect(compiled).toContain("4. Examples / N-shot");
      expect(compiled).toContain("5. Repeat Critical Instructions");
      expect(compiled).toContain("JSON schema");
      expect(compiled).toContain("Field semantics");
      expect(compiled).toContain("Critical rules");

      expect(compiled).not.toContain("Maintainer Metadata");
      expect(compiled).not.toContain(prompt.maintainer.purpose);
      for (const driftRisk of prompt.maintainer.driftRisks) {
        expect(compiled).not.toContain(driftRisk);
      }
    }
  });
});

function surface(id: ProviderCallId): ProviderSurfaceRegistryEntry {
  return providerSurfaceRegistry.find((entry) => entry.id === id) as ProviderSurfaceRegistryEntry;
}

function allObjectSchemasAreClosed(schema: unknown, path = "$"): string[] {
  if (!schema || typeof schema !== "object") {
    return [];
  }
  const value = schema as Record<string, unknown>;
  const violations =
    value.type === "object" && value.additionalProperties !== false
      ? [`${path} must set additionalProperties false`]
      : [];

  const propertyViolations =
    value.properties && typeof value.properties === "object"
      ? Object.entries(value.properties).flatMap(([key, nested]) => allObjectSchemasAreClosed(nested, `${path}.${key}`))
      : [];

  const itemViolations = value.items ? allObjectSchemasAreClosed(value.items, `${path}[]`) : [];
  return [...violations, ...propertyViolations, ...itemViolations];
}
