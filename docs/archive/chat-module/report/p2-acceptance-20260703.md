# P2 Acceptance: Contracts + Registry + Chat History DB Reader

Status: completed
Date: 2026-07-03
Scope: Phase 2 only. No LangChain runtime wiring, worker strategy switch, UI route, Product API route, or Postman collection change.

## 1. Preconditions

标准：P1 report exists, ADR-009~011 exist, and the current branch starts from green typecheck/test/lint.

命令：

```bash
test -f docs/persona_memory_v10/architecture/chat-module/report/p1-acceptance-20260702.md
test -f docs/persona_memory_v10/adr/ADR-009-provider-adapter-for-langchain-persona-chat.md
test -f docs/persona_memory_v10/adr/ADR-010-langgraph-checkpointer-not-product-truth.md
test -f docs/persona_memory_v10/adr/ADR-011-deepagents-package-rejected-for-persona-chat.md
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
```

输出摘录：

```text
P1 report + ADR-009 + ADR-010 + ADR-011 present
typecheck -> exit 0
test -> Test Files 47 passed (47), Tests 299 passed (299)
lint -> exit 0
```

结论：满足。

## 2. Contract Changes

标准：`packages/contracts/src/chat.ts` adds strict history input, bounded reply signals, `signalSource`, and bounded final reply `historyBlocks`; `personaChatFinalOutputSchema` remains status-free.

命令：

```bash
npx -y pnpm@9.15.4 contracts:check
```

输出摘录：

```text
Test Files 1 passed (1)
Tests 9 passed (9)
```

证据：

```text
getChatHistoryBlockInputSchema rejects limit=51 and extra keys.
personaReplySignalsSchema rejects 100 ambiguity signals.
replyStatusDecisionSchema requires signalSource: "model" | "regex_fallback".
personaReplyGenerateInputSchema parses historyBlocks and defaults to [] for current fixed runtime.
personaChatFinalOutputSchema reverse test still rejects replyStatus.
```

结论：满足。

## 3. Provider Surface Registry

标准：register `persona.chat_history.read.v1`, `persona.reply_signals.emit.v1`, `prompt.persona.chat_agent.system.v1`, `prompt.persona.reply.generate.v2`, and rewrite `deepagent.persona_chat_orchestrator.v1` to the consumed allowlist/config shape.

命令：

```bash
npx -y pnpm@9.15.4 provider-surface:check
```

输出摘录：

```text
Test Files 1 passed (1)
Tests 8 passed (8)
```

证据：

```text
persona_chat read_tool surfaces exactly:
- persona.chat_history.read.v1
- profile.read.relationship_block.v1
- profile.read.role_block.v1
- profile.read.topic_block.v1
- profile.read.workspace_roles.v1

workflow_control surfaces are not allowed for persona_chat.
deepagent.persona_chat_orchestrator.v1:
  maxToolRounds=6
  toolAllowlist=5 read tools + persona.reply_signals.emit.v1
  checkpointMode=trace_only
  runtime=fixed
  recentHistoryTurnsInjected=10
```

结论：满足。

## 4. DB History Reader

标准：`PersonaChatReadRepository.getChatHistoryBlock` is session-scoped, newest-first cursor-paginated, excludes the trigger/direct injected window, returns deterministic `[HistoryBlock]`, raises typed errors for cross-scope reads, and does not write DB rows.

命令：

```bash
npx -y pnpm@9.15.4 exec vitest run packages/db/src/persona-chat-read-repository.test.ts
```

输出摘录：

```text
Test Files 1 passed (1)
Tests 4 passed (4)
```

证据：

```text
25-message fixture:
- beforeMessageId=message_06 represents the exclusive boundary after the direct injected window.
- page 1 limit=3 returns message_05, message_04, message_03 newest-first.
- message_06 and message_25 are absent from the returned HistoryBlock.
- page 2 beforeMessageId=message_03 returns message_02, message_01.

scope checks:
- workspace A + session from workspace B -> CHAT_HISTORY_SCOPE_VIOLATION
- workspace B + session from workspace A -> CHAT_HISTORY_SCOPE_VIOLATION
- cursor message from another session/workspace -> CHAT_HISTORY_SCOPE_VIOLATION

read-only check:
- persona_chat_sessions, persona_chat_messages, persona_chat_tool_calls, and persona_chat_traces row counts are unchanged before/after history reads.
```

索引：existing migration already has `CREATE INDEX chat_messages_session_idx ON persona_chat_messages(session_id, created_at);`; no new migration was needed.

结论：满足。

## 5. Runtime Compatibility

标准：Phase 2 must not wire LangChain runtime or change final output status ownership, while current fixed runtime remains type-safe.

命令：

```bash
npx -y pnpm@9.15.4 test
```

输出摘录：

```text
Test Files 47 passed (47)
Tests 303 passed (303)
```

证据：

```text
packages/deepagent-runtime emits signalSource="regex_fallback" for fixed status decisions.
Current fixed final provider input carries historyBlocks=[] through contract parsing.
No LangChain worker strategy or API route is connected in P2.
No new dependency was added in P2.
```

结论：满足。

## 6. Browser, Postman, Provider

标准：Phase 2 has no UI/API/provider execution path change.

证据：

```text
Browser validation: N/A; no apps/web, Next proxy, or UI route changed by P2.
Postman smoke: N/A; no Product API, Next proxy, or API-backed workflow route changed by P2.
Provider availability check: N/A for P2; no provider-backed execution was implemented or invoked. P3 must rerun TEXT_* preflight before runtime work.
```

结论：满足。

## 7. Regression Tail

标准：每 Phase 固定尾栏。

命令与输出摘录：

```text
npx -y pnpm@9.15.4 typecheck
-> exit 0

npx -y pnpm@9.15.4 test
-> Test Files 47 passed (47), Tests 303 passed (303)

npx -y pnpm@9.15.4 lint
-> exit 0

git diff --check
-> exit 0

rg -n -i "TODO|FIXME|stub|placeholder|mock|fake|dummy" \
  packages/contracts/src/chat.ts \
  packages/contracts/src/contracts.test.ts \
  packages/provider-surface/src/index.ts \
  packages/provider-surface/src/provider-surface.test.ts \
  packages/db/src/persona-chat-read-repository.ts \
  packages/db/src/persona-chat-read-repository.test.ts \
  packages/deepagent-runtime/src/index.ts \
  packages/deepagent-runtime/src/persona-chat-orchestrator.test.ts \
  packages/deepagent-runtime/src/reply-status-enforcement.test.ts \
  apps/worker/src/persona-chat-reply-provider.test.ts
```

扫描输出摘录：

```text
packages/deepagent-runtime/src/persona-chat-orchestrator.test.ts: fake durable repository/profile reader/external provider boundary comments
apps/worker/src/persona-chat-reply-provider.test.ts: vi.stubGlobal and vi.fn().mockResolvedValueOnce fetch boundary mocks
```

解释：matches are test-only fakes/mocks at true system boundaries: durable repository/profile reader seams in deepagent-runtime unit tests and external provider `fetch` in worker provider-boundary tests. No implementation file contains TODO/FIXME/stub/placeholder/mock/fake/dummy matches from the scan.

涉及模块 README 已更新：

```text
packages/contracts/README.md
packages/provider-surface/README.md
packages/db/README.md
packages/deepagent-runtime/README.md
apps/worker/README.md
```

Architecture 04 §11 gates:

```text
contracts:check -> passed
provider-surface:check -> passed
db persona-chat-read repository test -> passed
repo typecheck/test/lint/diff-check -> passed
```

结论：满足。

---

## Addendum（2026-07-03 评审修复）：既有断言改动清单

评审发现：P2/P3 期间有既有测试断言被扩展，但未按硬边界规则（"不得为使测试通过而
修改既有测试断言；确需改动的逐条说明理由"）在报告中逐条列出。补记如下——全部改动
为合同 v2 / trace 元数据新增字段所强制的**增量扩展**，无断言被放宽或删除。

证据命令：`git diff HEAD -- <文件>`

| # | 文件 | 改动 | 理由 |
|---|---|---|---|
| 1 | `packages/deepagent-runtime/src/persona-chat-orchestrator.test.ts` | `generatePersonaReply` 调用断言对象增加 `historyBlocks: []`；fake reader 夹具增加 `getChatHistoryBlock` 方法 | `personaReplyGenerateInputSchema` v2 新增 `historyBlocks` 字段（default `[]`），fixed 路径固定传空数组；reader 接口新增历史方法 |
| 2 | `apps/worker/src/persona-chat-reply-provider.test.ts` | `providerRequest()` 夹具增加 `historyBlocks: []` | 同上，provider 请求类型随合同 v2 扩展 |
| 3 | `packages/contracts/src/contracts.test.ts`（personaReplyGenerateInputSchema 用例） | parse 输入与 `toMatchObject` 断言均增加 `historyBlocks` | 合同 v2 字段的正向覆盖，原字段断言原样保留 |
| 4 | `packages/contracts/src/contracts.test.ts`（personaChatTraceSchema 用例） | parse 输入与断言增加 `strategy`/`fallbackReason`/`rounds`/`stopReason` | P3 trace 元数据增列（migration 0003）的正向覆盖，原 `replyStatus` 断言原样保留 |

其余测试 diff 均为纯新增用例；`git diff HEAD --stat -- '*.test.ts'` 中的少量删除行
属上述 4 处断言对象的行内改写与 `packages/deepagent-runtime/src/index.ts` 重构
（648 行单文件 → barrel + orchestrator.ts）连带的测试 import 路径调整。
