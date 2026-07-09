# P1 Acceptance: LangChain Provider + Harness Spike

Status: completed with explicit adapter caveat
Date: 2026-07-02
Scope: Phase 1 only. No `apps/*`, `packages/*`, contracts, or DB production code changed.

## 1. Provider Gate

标准：`.env.local` contains `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, `TEXT_API_KEY`, and the endpoint is reachable.

命令：

```bash
npx -y pnpm@9.15.4 local:provider:check
```

输出摘录：

```text
provider_http=200
provider_status=completed
provider_response_id=present
provider_output_text_length=2
```

## 2. Spike A: Raw Responses Function Calling

标准：raw `${TEXT_BASE_URL}/responses` with `tools` returns a real `function_call` output item; Chinese prompt also hits.

命令：

```bash
npx -y pnpm@9.15.4 exec tsx scripts/spikes/langchain-chat/spike-a-preflight.ts
```

输出摘录：

```text
english_function_call: httpStatus=200 providerStatus=completed outputItems[0].type=function_call name=lookup_profile_block locale=en
chinese_function_call: httpStatus=200 providerStatus=completed outputItems[0].type=function_call name=lookup_profile_block locale=zh
reasoning_tokens=0 after thinking disabled
```

结论：满足。端点支持 function calling；没有触发 provider hard gate。

## 3. Spike B: ChatOpenAI Adapter

标准：`ChatOpenAI({ useResponsesApi: true })` validates tool binding and strict structured output compatibility.

命令：

```bash
npx -y pnpm@9.15.4 exec tsx scripts/spikes/langchain-chat/spike-b-chatopenai.ts
```

输出摘录：

```text
firstResponse.responseId=present
firstResponse.toolCallName=lookup_profile_block
firstResponse.toolCallArgs.locale=zh
chatOpenAIStructuredOutput.compatible=false
chatOpenAIStructuredOutput.error=Failed to parse. Text: "undefined"
rawResponsesStructuredOutput.httpStatus=200
rawResponsesStructuredOutput.providerStatus=completed
```

未满足：stock `ChatOpenAI.withStructuredOutput` 不能作为当前 Ark endpoint 的生产 adapter。

原因：raw endpoint strict `json_schema` 成功，但 `@langchain/openai` Responses converter/parser
对该 response shape 解析为 `undefined`。裁决见 ADR-009：P3 实现 custom Ark Responses chat model。

## 4. Spike C: Harness

标准：scripted fake model proves bounded loop, unknown tool surfacing, and deepagents kill criterion.

命令：

```bash
npx -y pnpm@9.15.4 exec tsx scripts/spikes/langchain-chat/spike-c-harness.ts
```

输出摘录：

```text
reactAgentMaxRoundProbe.maxRoundStopped=true
reactAgentUnknownToolProbe.unknownToolSurfaced=true
observedToolErrors=["Tool \"write_file\" not found"]
deepAgentBuiltinEvidence.killCriterionTriggered=true
publishedDeclarationBuiltinToolNames includes write_file, edit_file, read_file, execute, task, write_todos
```

结论：满足 harness 裁决。`deepagents` 触发 kill criterion；生产 harness 采用
`createReactAgent` / `createAgent`。裁决见 ADR-011。

## 5. Spike D: Dependency Matrix

标准：exact pins, zod v4 compatibility, Node 22-25 compatibility, supply-chain script scan.

命令：

```bash
npx -y pnpm@9.15.4 exec tsx scripts/spikes/langchain-chat/spike-d-dependency-matrix.ts
```

输出摘录：

```text
langchain=1.5.2 engines.node=>=20 hasPostinstallScript=false
@langchain/core=1.2.1 engines.node=>=20 zod peer=^3.25.76 || ^4
@langchain/langgraph=1.4.7 engines.node=>=18 zod peer=^3.25.32 || ^4.2.0
@langchain/openai=1.5.3 engines.node=>=20
deepagents=1.10.5 zod dependency=^4.3.6 hasPostinstallScript=false
zod=4.4.3
pnpm ls zod --depth=10 shows zod 4.4.3 only
```

结论：满足。All spike dependencies are exact root devDependency pins; no install/postinstall scripts were found in the reviewed package scripts.

## 6. ADR Deliverables

标准：ADR-009~011落档；ADR-008补 spike evidence。

证据：

```text
docs/persona_memory_v10/adr/ADR-009-provider-adapter-for-langchain-persona-chat.md
docs/persona_memory_v10/adr/ADR-010-langgraph-checkpointer-not-product-truth.md
docs/persona_memory_v10/adr/ADR-011-deepagents-package-rejected-for-persona-chat.md
docs/persona_memory_v10/adr/ADR-008-langchain-standard-components-for-persona-chat.md
```

结论：满足。ADR-009 includes a `未能验证项` section.

## 7. Browser/Postman

标准：Phase 1 has no UI/API workflow change.

证据：N/A by migration plan Phase 1. No browser or Postman validation required for spike-only work.

## 8. Regression Tail

标准：每 Phase 固定尾栏。

命令与输出摘录：

```text
npx -y pnpm@9.15.4 typecheck
-> exit 0

npx -y pnpm@9.15.4 test
-> Test Files 47 passed (47), Tests 299 passed (299)

npx -y pnpm@9.15.4 lint
-> exit 0

git diff --check
-> exit 0

rg -n "TODO|FIXME|stub|mock|fake|dummy" apps packages --glob '!**/*.test.ts' --glob '!**/*.test.tsx' --glob '!**/*.md'
-> exit 1, no implementation matches

rg -n "placeholder" apps packages --glob '!**/*.test.ts' --glob '!**/*.test.tsx' --glob '!**/*.md'
-> UI placeholder attributes only:
   apps/web/src/workspaces/LandingAuthFacadePage.tsx:453
   apps/web/src/workspaces/LandingAuthFacadePage.tsx:753
   apps/web/src/chat/PersonaChatPage.tsx:709
   apps/web/src/chat/PersonaChatPage.tsx:1054

npx -y pnpm@9.15.4 provider-surface:check
-> Test Files 1 passed (1), Tests 6 passed (6)

npx -y pnpm@9.15.4 contracts:check
-> Test Files 1 passed (1), Tests 9 passed (9)

npx -y pnpm@9.15.4 deepagent-runtime:check
-> Test Files 3 passed (3), Tests 11 passed (11)

rg -n "from ['\"]deepagents['\"]|write_todos|write_file|edit_file|read_file" apps packages --glob '!**/*.test.ts' --glob '!**/*.test.tsx' --glob '!**/*.md'
-> exit 1, no production imports/tool names
```

```text
module README updates: N/A; no direct apps/packages module code changed
Architecture 04 §11 gates: provider-surface/contracts/deepagent-runtime checks passed
```

结论：满足。
