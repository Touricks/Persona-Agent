import type { BrandedId, CorrectionGuidance } from "@persona-agent/contracts";

import type { AiPromptTemplate, LlmStructuredRequest } from "../provider/provider.js";
import { buildRequest } from "./shared.js";

export interface MemoryPatchRequestInput {
  workspaceId: BrandedId<"ws"> | string;
  corrections: CorrectionGuidance[];
}

export const memoryPatchTemplate: AiPromptTemplate = {
  id: "memory_patch.v1",
  purpose: "Build a memory patch candidate from active correction guidance.",
  responseName: "memory_patch",
  temperature: 0,
  metadata: {
    owner: "packages/ai",
    contract: "memoryPatchSchema"
  },
  messages: [
    {
      role: "system",
      content:
        "Return a memory patch JSON object from active correction guidance only. Keep source references explicit and do not create persona facts from evidence gaps."
    }
  ]
};

export function buildMemoryPatchRequest(input: MemoryPatchRequestInput): LlmStructuredRequest {
  return buildRequest(memoryPatchTemplate, input);
}
