export type ProviderCallId =
  | "window_extraction.core"
  | "window_extraction.dialogue"
  | "window_extraction.decision"
  | "window_extraction.relationship"
  | "window_extraction.topic"
  | "persona_grounded_answer";

export type ProviderSurfaceDomain = "core" | "dialogue" | "decision" | "relationship" | "topic" | "answer";

export type ProviderJsonSchema = Record<string, unknown>;

export interface ProviderPromptExample {
  label: string;
  input: string;
  output: string;
}

export interface ProviderPromptTemplate {
  id: string;
  maintainer: {
    purpose: string;
    driftRisks: string[];
  };
  modelFacingPrompt: {
    roleAndHighLevelTask: string;
    dynamicOrRetrievedContent: string;
    detailedTaskInstructions: string[];
    examples: ProviderPromptExample[];
    repeatCriticalInstructions: {
      jsonSchema: ProviderJsonSchema;
      fieldSemantics: string[];
      criticalRules: string[];
    };
  };
}

export interface ProviderJsonSchemaDefinition {
  id: string;
  schemaName: string;
  schemaVersion: string;
  jsonSchema: ProviderJsonSchema;
  runtimeParserRef: string;
}

export interface ProviderSurfaceRegistryEntry {
  id: ProviderCallId;
  domain: ProviderSurfaceDomain;
  promptTemplateId: string;
  jsonSchemaId: string;
  schemaName: string;
  schemaVersion: string;
  policyVersion: string;
  consumer: string;
  runtimeParserRef: string;
  status: "active" | "deprecated";
}
