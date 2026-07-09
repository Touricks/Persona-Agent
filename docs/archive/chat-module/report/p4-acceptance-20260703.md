# P4 Acceptance: Signal Quality And Chinese Fixtures

Date: 2026-07-03
Scope: Phase 4 only. Default runtime switch, UI, Postman, and Playwright remain out of scope for P4.

## Preconditions

标准：P3 acceptance report exists and includes a true `strategy='langchain'` trace id.

Evidence:

```text
docs/persona_memory_v10/architecture/chat-module/report/p3-acceptance-20260703.md
P3 trace id: chat_trace_d06e635f-87cd-4bb5-9238-423c841e538d
```

标准：`TEXT_*` provider preflight is callable.

Command:

```bash
npx -y pnpm@9.15.4 local:provider:check
```

Output excerpt:

```text
provider_http=200
provider_status=completed
provider_response_id=present
provider_output_text_length=2
```

## Registry Prompt And Tool Descriptions

标准：`prompt.persona.chat_agent.system.v1` is registered, versioned, bilingual, and includes tool-selection/signal guidance with synthetic Chinese examples.

Command:

```bash
rg -n "prompt.persona.chat_agent.system.v1|Tool choice guidance|zh_signals" packages/provider-surface/src/index.ts
```

Output excerpt:

```text
promptTemplateId: "prompt.persona.chat_agent.system.v1"
Tool choice guidance: call list_workspace_roles when a user names another person...
exampleRefs: ["synthetic.persona_chat_agent.tool_loop.v2", "synthetic.persona_chat_agent.zh_signals.v1"]
```

标准：six Persona Chat allowlist surfaces have registry-owned descriptions and runtime consumes them.

Command:

```bash
npx -y pnpm@9.15.4 provider-surface:check
rg -n "description: surfaceDescription|description: surface.description" packages/provider-surface/src/index.ts packages/deepagent-runtime/src/langchain/tools.ts
```

Output excerpt:

```text
provider-surface: 1 file / 8 tests passed
packages/provider-surface/src/provider-surface.test.ts asserts every allowlist description length > 40
packages/deepagent-runtime/src/langchain/tools.ts: description: surface.description
```

标准：production LangChain prompt text comes from registry.

Command:

```bash
rg -n "chatAgentPromptTemplateId|getProviderPromptTemplate" packages/deepagent-runtime/src/langchain/agent.ts
```

Output excerpt:

```text
chatAgentPromptTemplateId = "prompt.persona.chat_agent.system.v1"
const prompt = getProviderPromptTemplate(chatAgentPromptTemplateId)
```

## Signal Mapping And Fixtures

标准：Chinese fixture package exists and contains ambiguity, counterpart, topic, missing-domain, and mixed-language fixtures.

Command:

```bash
rg -n "personaChatSignalFixtures|zh_ambiguous_topic|zh_topic_project_rhythm|zh_counterpart_named" packages/deepagent-runtime/src/__fixtures__/persona-chat-signal-fixtures.ts
```

Output excerpt:

```text
personaChatSignalFixtures
zh_ambiguous_topic
zh_counterpart_named
zh_topic_project_rhythm
```

标准：signals map deterministically to all 8 `ReplyStatusReasonCode` values.

Command:

```bash
npx -y pnpm@9.15.4 deepagent-runtime:check
```

Output excerpt:

```text
deepagent-runtime: 4 files / 15 tests passed
```

Evidence: `packages/deepagent-runtime/src/reply-status-enforcement.test.ts` uses `replyStatusReasonCodeSchema.options` and asserts all eight reason codes, including `policy_blocked_from_profile_use`, are covered.

标准：LangChain path does not import fixed-path English regex helpers.

Command:

```bash
rg -n "inferTopicHint|detectAmbiguitySignals" packages/deepagent-runtime/src/langchain/
```

Output excerpt:

```text
zero matches (rg exit 1)
```

## Fake Model + Real Postgres Integration

标准：counterpart fixture writes relationship block id into `usedProfileBlockIds`.

Command:

```bash
npx -y pnpm@9.15.4 worker:check
```

Output excerpt:

```text
worker: 1 file / 30 tests passed
```

Evidence: `langchain runtime records relationship block ids selected by the model` scripts `get_relationship_profile_block` and asserts the relationship block id is included in the saved trace `used_profile_block_ids`.

标准：Chinese ambiguity fixture persists model-sourced clarification.

Command:

```bash
npx -y pnpm@9.15.4 worker:check
```

Output excerpt:

```text
worker: 1 file / 30 tests passed
```

Evidence: `langchain runtime persists Chinese ambiguity signals as model-sourced clarification` asserts `strategy="langchain"`, `fallbackReason=null`, `replyStatus="needs_clarification"`, and status tool output `signalSource="model"`, `reasonCode="ambiguous_topic"`.

## True Provider Runtime Evidence

标准：P4 provider-gated eval runs true provider and outputs per-fixture trace ids.

Command:

```bash
npx -y pnpm@9.15.4 exec tsx scripts/eval/persona-chat-signal-eval.ts
```

Output excerpt:

```json
{
  "event": "persona_chat_signal_eval",
  "results": [
    {
      "fixtureId": "zh_ambiguous_topic",
      "passed": true,
      "traceId": "chat_trace_738fea83-4df7-4490-a578-71f7e167461d",
      "checks": {
        "strategyLangChain": true,
        "noFallback": true,
        "signalSourceModel": true,
        "replyStatus": true,
        "oneClarifyingQuestion": true
      },
      "replyText": "请问你说的具体是哪件事呢？"
    },
    {
      "fixtureId": "zh_topic_project_rhythm",
      "passed": true,
      "traceId": "chat_trace_5f76e68f-5bc4-4a5b-a4e9-471779cf54d4",
      "checks": {
        "strategyLangChain": true,
        "noFallback": true,
        "signalSourceModel": true,
        "replyStatus": true,
        "topicToolCalled": true,
        "topicBlockUsed": true
      },
      "toolNames": ["search_topic_profile_block", "emit_persona_reply_signals", "assess_persona_reply_status", "generate_persona_reply"]
    },
    {
      "fixtureId": "zh_counterpart_named",
      "passed": true,
      "traceId": "chat_trace_ff6a01d0-ad88-42ed-932f-0018e2d3a40c",
      "checks": {
        "strategyLangChain": true,
        "noFallback": true,
        "signalSourceModel": true,
        "replyStatus": true,
        "relationshipToolCalled": true,
        "relationshipBlockUsed": true
      },
      "toolNames": ["list_workspace_roles", "get_relationship_profile_block", "get_role_profile_block", "get_role_profile_block", "emit_persona_reply_signals", "assess_persona_reply_status", "generate_persona_reply"]
    }
  ]
}
```

Trace ids:

- 中文歧义: `chat_trace_738fea83-4df7-4490-a578-71f7e167461d`
- 中文 topic: `chat_trace_5f76e68f-5bc4-4a5b-a4e9-471779cf54d4`
- counterpart: `chat_trace_ff6a01d0-ad88-42ed-932f-0018e2d3a40c`

All three traces assert `strategy='langchain'`, `fallbackReason=null`, and status tool output `signalSource='model'`.

## Static Gates

标准：production paths have no TODO/FIXME/stub/placeholder/mock/fake/dummy matches.

Command:

```bash
rg -n -i "TODO|FIXME|stub|placeholder|mock|fake|dummy" \
  packages/deepagent-runtime/src apps/worker/src packages/db/src packages/contracts/src packages/provider-surface/src \
  --glob '!**/*.test.ts' --glob '!**/*.test.tsx' --glob '!**/*.md'
```

Output excerpt:

```text
zero matches (rg exit 1)
```

标准：no production `deepagents` usage and no built-in write tools.

Command:

```bash
rg -n "deepagents" packages apps --glob '!*test*' --glob '!*.md'
rg -n "write_todos|write_file|edit_file" packages/deepagent-runtime/src
```

Output excerpt:

```text
zero matches (rg exit 1)
```

## Browser And Postman

Browser validation: N/A for P4. This phase does not edit UI, Next proxy routes, Product API routes, or workspace browser flows.

Postman validation: N/A for P4 per migration plan; no Product API or Next proxy routes changed.

## Regression Tail

Commands:

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check
```

Output excerpt:

```text
typecheck: exit 0
test: 48 files / 313 tests passed
lint: exit 0
git diff --check: exit 0
```

Module README updates:

- `packages/provider-surface/README.md`: Phase 4 prompt and tool descriptions.
- `packages/deepagent-runtime/README.md`: fixtures, registry prompt consumption, descriptions, and reason-code coverage.
- `apps/worker/README.md`: P4 LangChain integration invariants and Chinese ambiguity coverage.

## Manual Checks

- Clarification question relevance: `请问你说的具体是哪件事呢？` is appropriate for the ambiguous fixture `那件事你怎么看？`.
- Topic semantic accuracy: topic reply cites synthetic `项目节奏` memory content.
- Counterpart semantic accuracy: counterpart reply uses synthetic relationship-memory content for `李雷`.
- Broader 10-trace topicHint sampling remains a P5/P4+ quality-follow-up item; P4 required three runtime traces are complete.

## Result

P4 acceptance is satisfied. No unmet P4 acceptance item remains.
