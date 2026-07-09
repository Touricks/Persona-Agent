# ADR-009: Persona Chat LangChain Provider Adapter

Status: accepted 2026-07-02

## Decision

Persona Chat 的 LangChain runtime 不直接采用 `@langchain/openai` `ChatOpenAI`
Responses 模式作为生产 provider adapter。P3 应实现一个自研
`ArkResponsesChatModel`（命名可在实现时保持本意即可），继承 LangChain chat model
边界并复用现有 Ark `/responses` fetch 形态、超时、错误分类、redaction 与本地 trace
约定。

`@langchain/openai` 可保留为 spike/对照依赖，但进入生产路径前必须重新证明
`bindTools`、工具回传、strict structured output、错误分类都与 Ark endpoint 兼容。

## Evidence

- Spike A：`npx -y pnpm@9.15.4 exec tsx scripts/spikes/langchain-chat/spike-a-preflight.ts`
  对英文与中文 prompt 均返回 `type: "function_call"`，工具名
  `lookup_profile_block`，HTTP 200，provider status `completed`。
- Spike B：`ChatOpenAI({ useResponsesApi: true })` 的 `bindTools` 能返回
  `lookup_profile_block` tool call；同一端点 raw `/responses` strict `json_schema`
  输出成功。
- Spike B 同时证明 `ChatOpenAI.withStructuredOutput` 当前不兼容该 Ark response
  shape：解析失败为 `Failed to parse. Text: "undefined"`。

## Rationale

Raw Ark Responses endpoint 已证明支持 function calling 与 strict JSON schema；风险不在
provider 能力，而在 stock adapter 的 response conversion。生产链路需要稳定保留现有
provider 边界行为，不能把 structured-output converter bug 放入 Persona Chat 主链路。

## 未能验证项

- 高负载与并发下的 tool-call 延迟分布、429/5xx retry 分类与 BullMQ 重试映射。
- 多轮 `previous_response_id` 与 tool result continuation 的完整 Ark 语义。
- Ark endpoint 对 parallel tool calls 的精确定义；P3 默认仍应禁并行工具调用。
- `@langchain/openai` 未来版本是否修复当前 Responses converter 解析问题。
- Streaming Responses 与 callback token-level trace；P3 不依赖 streaming。

## Consequences

- P3 `src/langchain/model.ts` 需要先实现进程级 function-calling 能力探针；探针失败即
  降级 fixed runtime，不得 mock。
- Tool loop 仍使用 LangChain/LangGraph 标准 harness；provider adapter 只是模型边界。
- Final structured output 由 custom adapter 解析 raw `output[].content[]`，不能依赖
  `output_text` 必定存在。
