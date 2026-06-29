# Current Provider Surfaces

The active migration inventory contains six provider-facing prompt surfaces.

| Surface | Prompt Template | JSON Schema | Parser Boundary | Runtime Consumer |
| --- | --- | --- | --- | --- |
| `window_extraction.core` | `window_extraction_core_v1` | `core_window_output_v1` | `@persona-agent/contracts/coreWindowOutputSchema` | `packages/ai/src/v8/window-extraction.ts` |
| `window_extraction.dialogue` | `window_extraction_dialogue_v1` | `dialogue_window_output_v1` | `@persona-agent/contracts/dialogueWindowOutputSchema` | `packages/ai/src/v8/window-extraction.ts` |
| `window_extraction.decision` | `window_extraction_decision_v1` | `decision_window_output_v1` | `@persona-agent/contracts/decisionWindowOutputSchema` | `packages/ai/src/v8/window-extraction.ts` |
| `window_extraction.relationship` | `window_extraction_relationship_v1` | `relationship_window_output_v1` | `@persona-agent/contracts/relationshipWindowOutputSchema` | `packages/ai/src/v8/window-extraction.ts` |
| `window_extraction.topic` | `window_extraction_topic_v1` | `topic_window_output_v1` | `@persona-agent/contracts/topicWindowOutputSchema` | `packages/ai/src/v8/window-extraction.ts` |
| `persona_grounded_answer` | `persona_grounded_answer_v1` | `persona_answer_output_v1` | `@persona-agent/contracts/personaAnswerProviderOutputSchema` | `packages/ai/src/v8/persona-answer.ts` |

All six surfaces remain active and repo-owned at runtime. External prompt
workspace usage is limited to candidate experimentation until a promotion record
and traceability manifest are approved.
