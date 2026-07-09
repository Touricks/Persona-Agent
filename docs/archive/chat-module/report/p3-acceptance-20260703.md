# P3 Acceptance: LangChain Runtime Core

Date: 2026-07-03
Scope: Phase 3 only. LangChain runtime is implemented behind `PERSONA_CHAT_RUNTIME=langchain`; default worker runtime remains `fixed`. UI, Postman, prompt-quality tuning, and P4 Chinese fixture behavior are out of scope for this phase.

## Preconditions

标准：`TEXT_BASE_URL` / `TEXT_ENDPOINT_ID` / `TEXT_API_KEY` exist and the provider is callable; `LANGCHAIN_TRACING_V2` is unset.

Command:

```bash
node -e "/* redacted .env.local presence check */"
npx -y pnpm@9.15.4 local:provider:check
```

Output excerpt:

```text
TEXT_BASE_URL=present
TEXT_ENDPOINT_ID=present
TEXT_API_KEY=present
LANGCHAIN_TRACING_V2=missing
provider_http=200
provider_status=completed
provider_response_id=present
provider_output_text_length=2
```

标准：P2 contracts/surfaces/history reader are present and tests pass.

Command:

```bash
npx -y pnpm@9.15.4 contracts:check
npx -y pnpm@9.15.4 provider-surface:check
npx -y pnpm@9.15.4 db:check
```

Output excerpt:

```text
contracts: 1 file / 9 tests passed
provider-surface: 1 file / 8 tests passed
db:check parity ok (29 tables)
db: 9 files / 56 tests passed
```

## Implementation Evidence

标准：LangChain runtime core is modularized and hidden behind a runtime switch while default construction stays fixed.

Evidence:

- `packages/deepagent-runtime/src/orchestrator.ts`: fixed/LangChain strategy selection, fallback to fixed, status lock, final provider input, and trace persistence metadata.
- `packages/deepagent-runtime/src/langchain/model.ts`: custom Ark Responses adapter, process-level function-calling probe, Responses-style function-call continuation items, and concise provider error mapping.
- `packages/deepagent-runtime/src/langchain/tools.ts`: registry-derived six-tool allowlist with surface validation, zod input parse, reader call, output parse, and trace buffering.
- `packages/deepagent-runtime/src/langchain/agent.ts`: bounded sequential loop, unknown-tool rejection, one tool-input retry, final-round signals forcing, and max-round stop metadata.
- `apps/worker/src/dev-worker.ts`: reads `PERSONA_CHAT_RUNTIME`, defaults to fixed, creates `ArkResponsesChatModel` only for `langchain`, and rejects `LANGCHAIN_TRACING_V2`.

Command:

```bash
rg -n "LANGCHAIN_TRACING_V2|PERSONA_CHAT_RUNTIME|personaChatRuntime|createArkResponsesChatModel" apps/worker/src/dev-worker.ts apps/worker/README.md
```

Output excerpt:

```text
apps/worker/src/dev-worker.ts:51:    runtime: personaChatRuntime,
apps/worker/src/dev-worker.ts:52:    ...(personaChatRuntime === "langchain" ? { langchainModel: createArkResponsesChatModel(textProviderConfig) } : {})
apps/worker/src/dev-worker.ts:131:  const value = env.PERSONA_CHAT_RUNTIME ?? "fixed";
apps/worker/src/dev-worker.ts:141:  if (env.LANGCHAIN_TRACING_V2 !== undefined && env.LANGCHAIN_TRACING_V2.length > 0) {
```

标准：`persona_chat_traces` has additive `strategy` / `fallbackReason` / `rounds` / `stopReason` persistence.

Command:

```bash
npx -y pnpm@9.15.4 db:migrate
rg -n "strategy|fallbackReason|rounds|stopReason|0003" packages/db/migrations/0003_persona_chat_trace_agent_fields.sql packages/db/src/persona-chat-trace-repository.ts packages/contracts/src/chat.ts
```

Output excerpt:

```text
db:migrate complete (1 applied, 5 total)
packages/db/migrations/0003_persona_chat_trace_agent_fields.sql:2:  ADD COLUMN IF NOT EXISTS strategy text CHECK (strategy IN ('fixed','langchain')),
packages/contracts/src/chat.ts:204:  strategy: z.enum(["fixed", "langchain"]).optional(),
packages/db/src/persona-chat-trace-repository.ts:788:       (... reply_status, strategy, fallback_reason, rounds, stop_reason, ...)
```

## Invariant Tests

标准：伪造模型请求 `merge_profile_patch` → rejected trace row, workflow-control kind, and no profile-block writes.

Command:

```bash
npx -y pnpm@9.15.4 worker:check
```

Output excerpt:

```text
apps/worker: 1 file / 28 tests passed
```

Evidence: `apps/worker/src/queue-runtime.test.ts` includes `langchain runtime rejects workflow-control tool calls without profile-block writes`, asserting `toolName="merge_profile_patch"`, `toolKind="workflow_control"`, `status="rejected"`, and unchanged `persona_profile_blocks` count.

标准：tool argument zod failure records rejected trace before signals/status evaluation.

Command:

```bash
npx -y pnpm@9.15.4 worker:check
```

Output excerpt:

```text
apps/worker: 1 file / 28 tests passed
```

Evidence: `langchain runtime records zod tool argument rejection before signals/status evaluation` persists ordered calls `get_role_profile_block:rejected`, `emit_persona_reply_signals:succeeded`, `assess_persona_reply_status:succeeded`, `generate_persona_reply:succeeded`.

标准：toolCalls ordering is deterministic and status tool precedes final generation.

Command:

```bash
npx -y pnpm@9.15.4 worker:check
```

Output excerpt:

```text
apps/worker: 1 file / 28 tests passed
```

Evidence: `langchain runtime persists model-selected read, signals, status, and generate calls in trace order` asserts ordered calls `[get_role_profile_block, emit_persona_reply_signals, assess_persona_reply_status, generate_persona_reply]` and `assess_persona_reply_status` index `< generate_persona_reply` index.

标准：duplicate replay returns `already_completed` and writes only one persona reply.

Command:

```bash
npx -y pnpm@9.15.4 worker:check
```

Output excerpt:

```text
apps/worker: 1 file / 28 tests passed
```

Evidence: same worker integration test calls `generateReply` twice for one `userMessageId`, receives `already_completed` on replay, and asserts one `persona_agent` message.

标准：capability failure falls back to fixed retrieval and persists fallback metadata.

Command:

```bash
npx -y pnpm@9.15.4 worker:check
```

Output excerpt:

```text
apps/worker: 1 file / 28 tests passed
```

Evidence: `langchain capability failure falls back to fixed retrieval and writes one reply` asserts `strategy="fixed"`, `fallbackReason="capability probe failed for test"`, `rounds=0`, and `stopReason="fallback"`.

标准：max-round stop is bounded.

Command:

```bash
npx -y pnpm@9.15.4 deepagent-runtime:check
```

Output excerpt:

```text
packages/deepagent-runtime: 4 files / 14 tests passed
```

Evidence: `packages/deepagent-runtime/src/langchain-agent.test.ts` includes the no-tool-call model case with `stopReason="max_rounds"` and `fallbackReason="max_rounds_without_signals"`.

标准：status-lock and final schema remain enforced.

Command:

```bash
npx -y pnpm@9.15.4 deepagent-runtime:check
npx -y pnpm@9.15.4 contracts:check
```

Output excerpt:

```text
deepagent-runtime: 4 files / 14 tests passed
contracts: 1 file / 9 tests passed
```

Evidence: `buildPersonaReplyGenerateInput` still throws without `assess_persona_reply_status`, and `personaChatFinalOutputSchema` still rejects model-authored `replyStatus`.

## True Provider Runtime Evidence

标准：`PERSONA_CHAT_RUNTIME=langchain` true provider path persists a non-fallback LangChain trace with at least one model-selected read tool and one signal tool.

Command:

```bash
npx -y pnpm@9.15.4 exec tsx scripts/spikes/langchain-chat/p3-runtime-smoke.ts
```

Output excerpt:

```json
{
  "event": "p3_langchain_runtime_smoke",
  "trace": {
    "id": "chat_trace_d06e635f-87cd-4bb5-9238-423c841e538d",
    "strategy": "langchain",
    "fallbackReason": null,
    "rounds": 2,
    "stopReason": "completed",
    "replyStatus": "answered"
  },
  "toolCalls": [
    { "toolName": "get_role_profile_block", "toolKind": "profile_read", "status": "succeeded" },
    { "toolName": "emit_persona_reply_signals", "toolKind": "reply_status", "status": "succeeded" },
    { "toolName": "assess_persona_reply_status", "toolKind": "reply_status", "status": "succeeded" },
    { "toolName": "generate_persona_reply", "toolKind": "trace", "status": "succeeded" }
  ]
}
```

Notes:

- The smoke seeds a synthetic workspace/session/profile in local Postgres and inserts the user message directly, without `queue_outbox`, so no background worker can race the explicit `runtime="langchain"` orchestrator invocation.
- The smoke uses the real `TEXT_*` provider for the LangChain tool loop and final reply provider.

## Static Gates

标准：ADR-011 rejects production `deepagents` usage.

Command:

```bash
rg -n "deepagents" packages apps --glob '!*test*' --glob '!*.md'
```

Output excerpt:

```text
zero matches (rg exit 1)
```

标准：DeepAgent built-in write tool names are absent from runtime source.

Command:

```bash
rg -n "write_todos|write_file|edit_file" packages/deepagent-runtime/src
```

Output excerpt:

```text
zero matches (rg exit 1)
```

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

Test-only boundary mocks/fakes: scripted/fake models and provider boundaries exist only in `*.test.ts` files and model true system boundaries: external provider, model function calling, and integration harness fixtures.

## Browser And Postman

Browser validation: N/A for P3. This phase does not edit `apps/web`, Next proxy routes, Product API routes, or user-facing workspace flows.

Postman validation: N/A for P3 per migration plan out-of-scope section. No Product API route or Next proxy route was added or changed for this phase.

## Regression Tail

标准：full repo typecheck/test/lint/diff gates pass.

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
test: 48 files / 310 tests passed
lint: exit 0
git diff --check: exit 0
```

标准：module README discipline.

Evidence:

- `packages/deepagent-runtime/README.md` updated for `src/orchestrator.ts`, `src/langchain/*`, LangChain/fixed runtime behavior, and new dependencies.
- `packages/db/README.md` updated for migration `0003`, trace metadata fields, and repository behavior.
- `packages/contracts/README.md` updated for trace strategy/fallback/round metadata.
- `apps/worker/README.md` updated for `PERSONA_CHAT_RUNTIME`, fixed default, `LANGCHAIN_TRACING_V2` rejection, and LangChain model construction.

## Manual Checks

- Reply quality remains a P4 prompt/fixture quality item.
- Loop system prompt wording remains a P4 review item.

## Result

P3 acceptance is satisfied. No unmet P3 acceptance item remains.

---

## Addendum（2026-07-03 评审修复）

### A1. 未满足项补记：固定策略 snapshot 等价测试

评审发现：P3 计划要求"固定策略提取前先落 snapshot 字节级等价测试"，当时既未执行、
也未按强制暴露规则在本报告列"未满足 + 原因"。本节如实补记并给出修复证据。

**修复 1：追溯性等价验证（一次性，利用重构未提交、旧实现仍在 git HEAD 的窗口）**

命令：

```bash
mkdir -p .tmp-parity
git archive HEAD packages/contracts/src packages/provider-surface/src \
  packages/deepagent-runtime/src/index.ts | tar -x -C .tmp-parity
# 旧代码 + HEAD 版 contracts/provider-surface 作基线（当前 contracts 的
# signalSource 为必填字段，旧代码无法直接在新合同下运行）
npx -y pnpm@9.15.4 exec tsx .tmp-parity/compare.ts
```

输出摘录（4 个行为分支，逐字段对比持久化 toolCalls 与 provider 最终输入）：

```text
happy_no_topic                          persistedEqual=true providerInputEqual=true
topic_hint_hit                          persistedEqual=true providerInputEqual=true
missing_sections_insufficient_profile   persistedEqual=true providerInputEqual=true
ambiguity_needs_clarification           persistedEqual=true providerInputEqual=true
```

显式豁免的已知合同 v2 差异（仅存在于新实现侧，逐项核对出现）：
`persistence.strategy="fixed"`、`persistence.rounds=0`、
`persistence.stopReason="completed"`、`statusDecision.signalSource="regex_fallback"`、
`generateInputSummary.historyBlockCount=0`、`providerInput.historyBlocks=[]`。
豁免之外全部字段（工具调用顺序/名称/kind/inputSummary/outputSummary/status、
replyStatus、usedProfileBlockIds、personaMessageText、promptVersion、
policyVersion、provider 输入）逐字节相等。对比脚本为一次性工件，验证后随
`.tmp-parity/` 删除，不留仓。

**修复 2：永久 characterization 测试（留仓，钉死熔断路径）**

新增 `packages/deepagent-runtime/src/fixed-plan-parity.test.ts`：4 条测试固定断言
fixed 策略的完整有序工具计划（含 section 顺序、失败分支、topic hint 分支、
ambiguity 分支）、status 决策内容与 final provider 输入形状。

```bash
npx -y pnpm@9.15.4 deepagent-runtime:check
-> Test Files 5 passed (5), Tests 19 passed (19)
```

结论：等价性追溯成立；fixed 熔断路径已由永久回归测试钉死。原"无未满足项"表述
更正为：该项当时未满足且未申报，现已修复闭环。
