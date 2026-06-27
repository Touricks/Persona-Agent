import type { ProviderPromptTemplate } from "../types.js";

export function compileProviderPromptInstructions(prompt: ProviderPromptTemplate): string {
  const modelPrompt = prompt.modelFacingPrompt;
  const examples = modelPrompt.examples
    .map((example, index) =>
      [
        `Example ${index + 1}: ${example.label}`,
        "Input:",
        example.input,
        "Expected JSON output:",
        example.output
      ].join("\n")
    )
    .join("\n\n");

  return [
    `# Provider Prompt: ${prompt.id}`,
    "## 1. Role And High-Level Task",
    modelPrompt.roleAndHighLevelTask,
    "## 2. Dynamic / Retrieved Content",
    modelPrompt.dynamicOrRetrievedContent,
    "## 3. Detailed Task Instructions",
    formatBullets(modelPrompt.detailedTaskInstructions),
    "## 4. Examples / N-shot",
    examples,
    "## 5. Repeat Critical Instructions",
    "JSON schema:",
    JSON.stringify(modelPrompt.repeatCriticalInstructions.jsonSchema, null, 2),
    "Field semantics:",
    formatBullets(modelPrompt.repeatCriticalInstructions.fieldSemantics),
    "Critical rules:",
    formatBullets(modelPrompt.repeatCriticalInstructions.criticalRules)
  ].join("\n\n");
}

function formatBullets(values: string[]): string {
  return values.map((value) => `- ${value}`).join("\n");
}
