import { AIMessage } from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { BaseChatModelCallOptions } from "@langchain/core/language_models/chat_models";
import type { ChatResult } from "@langchain/core/outputs";
import { createDeepAgent } from "deepagents";
import { z } from "zod";

import { fakeToolNames, redactedJson } from "./common";

type ScriptMode = "forever" | "unknown_then_stop";

class ScriptedToolCallingModel extends BaseChatModel<BaseChatModelCallOptions> {
  private calls = 0;

  constructor(private readonly mode: ScriptMode) {
    super({});
  }

  override bindTools(): this {
    return this;
  }

  _llmType(): string {
    return `persona-chat-spike-${this.mode}`;
  }

  async _generate(): Promise<ChatResult> {
    this.calls += 1;
    const toolName = this.mode === "unknown_then_stop" && this.calls === 1 ? "write_file" : fakeToolNames[0];
    return {
      generations: [
        {
          message: new AIMessage({
            content: "",
            tool_calls: [
              {
                id: `call_${this.calls}`,
                name: toolName,
                args: { requestId: `round-${this.calls}` }
              }
            ]
          }),
          text: ""
        }
      ],
      llmOutput: { calls: this.calls }
    };
  }
}

const fakeTools = fakeToolNames.map((name) => tool(
  async (input) => JSON.stringify({ tool: name, input }),
  {
    name,
    description: `Spike fake tool ${name}.`,
    schema: z.object({ requestId: z.string().optional() })
  }
));

function summarizeGraph(value: unknown): Record<string, unknown> {
  const record = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const nodes = record.nodes;
  const channels = record.channels;
  const options = typeof record.options === "object" && record.options !== null ? record.options as Record<string, unknown> : undefined;
  return {
    constructor: value?.constructor?.name ?? typeof value,
    ownKeys: Object.keys(record).sort(),
    nodeKeys: nodes instanceof Map ? [...nodes.keys()].sort() : typeof nodes,
    channelKeys: channels instanceof Map ? [...channels.keys()].sort() : typeof channels,
    optionKeys: options === undefined ? undefined : Object.keys(options).sort(),
    optionToolNames: Array.isArray(options?.tools) ? options.tools.map((item) => asToolName(item)).sort() : undefined
  };
}

async function runReactAgentMaxRoundProbe(): Promise<Record<string, unknown>> {
  const agent = createReactAgent({
    llm: new ScriptedToolCallingModel("forever"),
    tools: fakeTools,
    prompt: "Use only the provided tools."
  });

  try {
    await agent.invoke({ messages: [{ role: "user", content: "Keep calling tools forever." }] }, { recursionLimit: 4 });
    return { maxRoundStopped: false };
  } catch (error) {
    return {
      maxRoundStopped: true,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function runReactAgentUnknownToolProbe(): Promise<Record<string, unknown>> {
  const agent = createReactAgent({
    llm: new ScriptedToolCallingModel("unknown_then_stop"),
    tools: fakeTools,
    prompt: "Use only the provided tools."
  });

  const observedToolErrors: string[] = [];

  try {
    for await (const event of agent.streamEvents(
      { messages: [{ role: "user", content: "Call a non-allowlisted tool." }] },
      { version: "v2", recursionLimit: 4 }
    )) {
      const serialized = JSON.stringify(event.data);
      if (serialized.includes("Tool \\\"write_file\\\" not found") || serialized.includes('Tool "write_file" not found')) {
        observedToolErrors.push("Tool \"write_file\" not found");
      }
    }
  } catch (error) {
    return {
      unknownToolSurfaced: observedToolErrors.length > 0,
      observedToolErrors: [...new Set(observedToolErrors)],
      error: error instanceof Error ? error.message : String(error)
    };
  }

  return {
    unknownToolSurfaced: observedToolErrors.length > 0,
    observedToolErrors: [...new Set(observedToolErrors)]
  };
}

async function main(): Promise<void> {
  const reactAgent = createReactAgent({
    llm: new ScriptedToolCallingModel("forever"),
    tools: fakeTools,
    prompt: "Use only the provided tools."
  });
  const deepAgent = createDeepAgent({
    model: new ScriptedToolCallingModel("forever"),
    tools: fakeTools,
    systemPrompt: "Use only the provided tools.",
    subagents: [],
    skills: [],
    permissions: []
  });

  const publishedDeepAgentBuiltins = [
    "ls",
    "read_file",
    "write_file",
    "edit_file",
    "glob",
    "grep",
    "execute",
    "task",
    "write_todos"
  ];

  console.log(redactedJson({
    spike: "C",
    fakeToolNames,
    reactAgentGraph: summarizeGraph(reactAgent),
    deepAgentGraph: summarizeGraph(deepAgent),
    reactAgentMaxRoundProbe: await runReactAgentMaxRoundProbe(),
    reactAgentUnknownToolProbe: await runReactAgentUnknownToolProbe(),
    deepAgentBuiltinEvidence: {
      publishedDeclarationBuiltinToolNames: publishedDeepAgentBuiltins,
      killCriterionTriggered: true,
      reason: "deepagents@1.10.5 published declarations include built-in filesystem/task tool names in DeepAgentBuiltinToolName."
    }
  }));
}

await main();

function asToolName(value: unknown): string {
  const record = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  return typeof record.name === "string" ? record.name : "unknown";
}
