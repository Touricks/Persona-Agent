import { HumanMessage, ToolMessage } from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";

import { asRecord, loadProviderConfig, previewText, redactedJson, summarizeResponseItems } from "./common";

const toolInputSchema = z.object({
  blockId: z.string().min(1),
  locale: z.enum(["en", "zh"])
});

const finalOutputSchema = z.object({
  messageText: z.string().min(1),
  usedToolResult: z.string().min(1)
});

async function main(): Promise<void> {
  const config = loadProviderConfig();
  const model = new ChatOpenAI({
    apiKey: config.apiKey,
    configuration: {
      baseURL: config.baseUrl
    },
    maxRetries: 0,
    maxTokens: 768,
    model: config.endpointId,
    timeout: 300_000,
    useResponsesApi: true
  });

  const lookupProfileBlock = tool(
    async (input) => JSON.stringify({
      blockId: input.blockId,
      locale: input.locale,
      profileBlock: `[ProfileBlock]\nblockId: ${input.blockId}\nlocale: ${input.locale}\nsummary: Spike-only profile block.`
    }),
    {
      name: "lookup_profile_block",
      description: "Read one spike-only profile block by id and locale.",
      schema: toolInputSchema
    }
  );

  const userMessage = new HumanMessage("Call lookup_profile_block with blockId role-core and locale zh, then summarize the tool result.");
  const toolBoundModel = model.bindTools([lookupProfileBlock], { tool_choice: "required" });
  const firstResponse = await toolBoundModel.invoke([userMessage]);
  const firstToolCall = firstResponse.tool_calls?.[0];

  if (firstToolCall === undefined) {
    throw new Error("Spike B failed: ChatOpenAI did not return a tool call.");
  }

  const parsedArgs = toolInputSchema.parse(firstToolCall.args);
  const toolOutput = await lookupProfileBlock.invoke(parsedArgs);
  const toolMessage = new ToolMessage({
    content: toolOutput,
    name: firstToolCall.name,
    tool_call_id: firstToolCall.id ?? "spike_b_call"
  });

  let structuredOutput: unknown;
  let structuredOutputError: string | null = null;

  try {
    const structuredModel = model.withStructuredOutput(finalOutputSchema, {
      name: "persona_chat_spike_final",
      method: "jsonSchema",
      strict: true
    });
    structuredOutput = finalOutputSchema.parse(await structuredModel.invoke([
      userMessage,
      firstResponse,
      toolMessage,
      new HumanMessage("Return a strict structured summary of the tool result.")
    ]));
  } catch (error) {
    structuredOutputError = summarizeError(error);
  }

  const rawStructuredResponse = await fetch(`${config.baseUrl}/responses`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model: config.endpointId,
      store: false,
      stream: false,
      max_output_tokens: 512,
      text: {
        format: {
          type: "json_schema",
          name: "persona_chat_spike_final",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              messageText: { type: "string" },
              usedToolResult: { type: "string" }
            },
            required: ["messageText", "usedToolResult"]
          }
        }
      },
      input: [
        {
          role: "user",
          content: [{ type: "input_text", text: "Return JSON with messageText=ok and usedToolResult=block." }]
        }
      ]
    })
  });
  const rawStructuredBody = await rawStructuredResponse.json() as { id?: string; status?: string; output?: unknown; error?: unknown };
  const metadata = asRecord(firstResponse.response_metadata);

  console.log(redactedJson({
    spike: "B",
    chatOpenAI: {
      useResponsesApi: true,
      baseUrlHost: new URL(config.baseUrl).host,
      model: config.endpointId
    },
    firstResponse: {
      responseId: typeof metadata.id === "string" ? "present" : "unknown",
      toolCallName: firstToolCall.name,
      toolCallArgs: parsedArgs
    },
    toolLoop: {
      localToolOutputPreview: previewText(toolOutput)
    },
    chatOpenAIStructuredOutput: {
      compatible: structuredOutputError === null,
      parsed: structuredOutput ?? null,
      error: structuredOutputError
    },
    rawResponsesStructuredOutput: {
      httpStatus: rawStructuredResponse.status,
      providerStatus: rawStructuredBody.status ?? "missing",
      responseId: typeof rawStructuredBody.id === "string" ? "present" : "missing",
      outputItems: summarizeResponseItems(rawStructuredBody.output),
      error: rawStructuredBody.error ?? null
    },
    decisionSignal: structuredOutputError === null
      ? "ChatOpenAI Responses adapter can be used directly."
      : "ChatOpenAI bindTools works, but withStructuredOutput is incompatible with this Ark response shape; prefer a custom Ark Responses chat model."
  }));
}

await main();

function summarizeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return String(error);
}
