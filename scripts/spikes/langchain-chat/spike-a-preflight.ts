import { performance } from "node:perf_hooks";

import {
  hasFunctionCallOutput,
  loadProviderConfig,
  redactedJson,
  summarizeResponseItems
} from "./common";

type ProviderResponse = {
  id?: string;
  status?: string;
  output?: unknown;
  usage?: unknown;
  error?: {
    code?: string;
    message?: string;
  };
};

const functionTool = {
  type: "function",
  name: "lookup_profile_block",
  description: "Return a compact persona profile block for the requested role.",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      blockId: {
        type: "string",
        description: "Profile block id to read."
      },
      locale: {
        type: "string",
        enum: ["en", "zh"]
      }
    },
    required: ["blockId", "locale"]
  },
  strict: true
} as const;

const strictJsonFormat = {
  type: "json_schema",
  name: "persona_chat_spike_summary",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      decision: { type: "string" },
      reason: { type: "string" }
    },
    required: ["decision", "reason"]
  }
} as const;

async function main(): Promise<void> {
  const config = loadProviderConfig();
  const cases = [
    {
      name: "english_function_call",
      text: "Use the lookup_profile_block tool for blockId role-core and locale en. Do not answer in plain text."
    },
    {
      name: "chinese_function_call",
      text: "请调用 lookup_profile_block 工具读取 blockId 为 role-core、locale 为 zh 的资料块。不要用纯文本回答。"
    }
  ] as const;

  for (const testCase of cases) {
    const startedAt = performance.now();
    const response = await fetch(`${config.baseUrl}/responses`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: config.endpointId,
        store: false,
        stream: false,
        max_output_tokens: 2048,
        thinking: { type: "disabled" },
        tools: [functionTool],
        tool_choice: "required",
        text: { format: strictJsonFormat },
        input: [
          {
            role: "user",
            content: [{ type: "input_text", text: testCase.text }]
          }
        ]
      })
    });
    const body = await response.json() as ProviderResponse;
    const latencyMs = Math.round(performance.now() - startedAt);
    const itemSummary = summarizeResponseItems(body.output);
    const functionCallReturned = hasFunctionCallOutput(body.output);

    console.log(redactedJson({
      spike: "A",
      case: testCase.name,
      httpStatus: response.status,
      providerStatus: body.status ?? "missing",
      responseId: typeof body.id === "string" ? "present" : "missing",
      latencyMs,
      outputItems: itemSummary,
      functionCallReturned,
      usage: body.usage ?? null,
      error: body.error ?? null
    }));

    if (!response.ok || body.status !== "completed" || !functionCallReturned) {
      throw new Error(`Spike A failed ${testCase.name}: provider did not return a completed function_call output item.`);
    }
  }
}

await main();
