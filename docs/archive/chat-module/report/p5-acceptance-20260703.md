# P5 Acceptance - Default Switch And Integration Closure

Date: 2026-07-03
Scope: Phase 5 only: default `PERSONA_CHAT_RUNTIME=langchain`, worker preflight, Trace UI read-only metadata, versioned Postman collection, browser/API runtime evidence, fallback evidence, and final gates.

## Preconditions

标准：P4 acceptance exists with the three Chinese runtime traces.

命令：
```bash
test -f docs/persona_memory_v10/architecture/chat-module/report/p4-acceptance-20260703.md
```

输出摘录：file exists. P4 report records:
- ambiguity trace `chat_trace_738fea83-4df7-4490-a578-71f7e167461d`
- topic trace `chat_trace_5f76e68f-5bc4-4a5b-a4e9-471779cf54d4`
- counterpart trace `chat_trace_ff6a01d0-ad88-42ed-932f-0018e2d3a40c`

标准：TEXT provider settings are present and reachable.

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

标准：service can fully restart.

命令：
```bash
npx -y pnpm@9.15.4 local:test:restart
```

输出摘录：
```text
postgres/redis/minio healthy
api=started
web=started
worker=started
worker_redis=PONG
api_health_url=http://127.0.0.1:8787/api/system/health
web_url=http://127.0.0.1:3000
```

Worker log after restart:
```json
{"status":"ready","service":"persona-memory-worker","personaChatRuntime":"langchain","queues":["profile-build","chat-transcript-import","chat-response"],"outboxPublisher":"enabled"}
```

`.env.local` check: `PERSONA_CHAT_RUNTIME=<unset>`, so `langchain` is the code default, not an env override.

## Implementation Evidence

标准：worker default is LangChain, fixed kill switch remains, and function-calling capability preflight runs before accepting worker jobs.

命令：
```bash
rg -n "PERSONA_CHAT_RUNTIME|ensureFunctionCallingAvailable|LANGCHAIN_TRACING_V2|personaChatRuntime" apps/worker/src/dev-worker.ts apps/worker/src/queue-runtime.test.ts apps/worker/README.md
npx -y pnpm@9.15.4 worker:check
```

输出摘录：
```text
loadPersonaChatRuntime({}) -> langchain
loadPersonaChatRuntime({ PERSONA_CHAT_RUNTIME: "fixed" }) -> fixed
assertLangChainTracingDisabled({ LANGCHAIN_TRACING_V2: "true" }) throws
personaChatLangChainModel?.ensureFunctionCallingAvailable()
Tests: 31 passed
```

标准：agent errors map to retryable/final/failed_final paths and do not hang.

命令：
```bash
npx -y pnpm@9.15.4 worker:check
```

输出摘录：
```text
queue worker invokes exhaustion callback exactly once after retryable attempts run out
queue worker fails final classified errors immediately without retries
job exhaustion flips chat outbox to failed_final so response status reports failed
failed_final outbox flip never overrides a durable completed reply
```

标准：Trace UI renders strategy/rounds/stopReason/fallbackReason, ordered calls, and fallback rate as read-only state.

命令：
```bash
npx -y pnpm@9.15.4 --filter @persona-memory/web web:check
npx -y pnpm@9.15.4 exec vitest run apps/web/src/trace/TraceConsoleChatDetailView.test.tsx --passWithNoTests
```

输出摘录：
```text
Next build compiled successfully
TraceConsoleChatDetailView.test.tsx passed
Assertions include Agent strategy, Agent rounds, Stop reason, Fallback reason, and 0% fallback rate.
```

Trace UI remains read-only: no new write controls; screen-to-contract matrix updated at `docs/persona_memory_v10/ui/screen_to_contract_matrix.md`.

标准：versioned Postman collection copied from root, root not edited, includes happy path / clarification envelope / missing-profile envelope / history trace / Chinese scenarios / typed cross-session error, and stores no secrets.

命令：
```bash
node -e "const c=require('./docs/logs/postman/version/202607030128-chat-langchain-runtime.json'); console.log(c.item.at(-1).name, c.item.at(-1).item.length)"
npx -y newman run docs/logs/postman/version/202607030128-chat-langchain-runtime.json \
  --folder "05 Persona Chat LangChain Runtime P5" \
  --env-var baseUrl=http://127.0.0.1:8787 \
  --env-var workspaceId=workspace_p5_mr3sbk4o_e4393834 \
  --env-var targetRoleId=role_p5_mr3sbk4o_e4393834 \
  --env-var historySessionId=chat_session_p5hist_mr3shxnh_f2e54b81 \
  --env-var historyUserMessageId=chat_message_fe2ba859-69e2-450a-8071-3027e97f4acd \
  --env-var crossSessionId=chat_session_p5hist_mr3shxnh_f2e54b81 \
  --delay-request 1000 \
  --reporters cli,json \
  --reporter-json-export apps/web/output/playwright/p5-chat-langchain-runtime/postman-newman.json
```

输出摘录：
```text
05 Persona Chat LangChain Runtime P5: 11 cases
requests: 28 executed, 0 failed
assertions: 30 executed, 0 failed
```

Secret scan result: only descriptive text saying no provider keys or bearer tokens are stored; no auth headers, provider keys, DB URLs, Redis URLs, or bearer token values were added.

## Runtime Evidence

标准：default-on true provider path via API/browser creates non-fallback LangChain traces.

命令：
```bash
PERSONA_P5_WORKSPACE_ID=workspace_p5_mr3sbk4o_e4393834 \
PERSONA_P5_TARGET_ROLE_ID=role_p5_mr3sbk4o_e4393834 \
PERSONA_P5_HISTORY_SESSION_ID=chat_session_p5hist_mr3shxnh_f2e54b81 \
npx -y pnpm@9.15.4 --filter @persona-memory/web exec tsx scripts/check-p5-chat-langchain-runtime.ts
```

输出摘录 and evidence:

| Round | Trace id | Required evidence | Screenshot paths |
|---|---|---|---|
| Chinese topic | `chat_trace_2da64ebc-8f74-41c0-ae23-1a07c82480ff` | `strategy=langchain`, `fallbackReason=null`, tools `search_topic_profile_block`, `emit_persona_reply_signals`, `assess_persona_reply_status`, `generate_persona_reply`, replyStatus `answered`, response length 166 | `apps/web/output/playwright/p5-chat-langchain-runtime/topic-chat.png`, `apps/web/output/playwright/p5-chat-langchain-runtime/topic-trace.png` |
| Ambiguous Chinese | `chat_trace_81d37e8c-c962-400e-80bc-c251154e461c` | `strategy=langchain`, `fallbackReason=null`, replyStatus `needs_clarification`, exactly one question mark, response length 9 | `apps/web/output/playwright/p5-chat-langchain-runtime/ambiguous-chat.png`, `apps/web/output/playwright/p5-chat-langchain-runtime/ambiguous-trace.png` |
| Long history | `chat_trace_d78b5763-2402-44cc-969e-77217ea8f996` | `strategy=langchain`, `fallbackReason=null`, tools `get_role_profile_block`, `get_chat_history_block`, `emit_persona_reply_signals`, `assess_persona_reply_status`, `generate_persona_reply`, replyStatus `answered`, reply contains seeded code `青石-17` | `apps/web/output/playwright/p5-chat-langchain-runtime/history-chat.png`, `apps/web/output/playwright/p5-chat-langchain-runtime/history-trace.png` |

Structured evidence file: `apps/web/output/playwright/p5-chat-langchain-runtime/p5-chat-langchain-runtime.json`.

人工检查项：history reply context quality is weak-asserted by structure plus nonempty answer and `containsSeedCode=true`; semantic naturalness remains a manual review item.

标准：ordinary chat does not write long-term memory profile blocks.

命令：
```bash
cat apps/web/output/playwright/p5-chat-langchain-runtime/profile-block-count-before.json
cat apps/web/output/playwright/p5-chat-langchain-runtime/profile-block-count-after.json
```

输出摘录：
```json
{
  "beforeProfileBlockCount": 4,
  "afterProfileBlockCount": 4,
  "unchanged": true
}
```

标准：cross-session history probe surfaces typed error, not empty data.

命令：
```bash
cat apps/web/output/playwright/p5-chat-langchain-runtime/cross-session-history-error.json
```

输出摘录：
```json
{
  "errorName": "PersonaChatReadRepositoryError",
  "errorCode": "CHAT_HISTORY_SCOPE_VIOLATION",
  "ok": true
}
```

标准：capability probe failure still delivers a fixed fallback reply and persists `fallbackReason`.

命令：
```bash
cat apps/web/output/playwright/p5-chat-langchain-runtime/fallback-capability-probe.json
```

输出摘录：
```json
{
  "result": {
    "status": "completed",
    "traceId": "chat_trace_3ad1031d-a8b8-43a8-95d8-9b8b8afd4af4",
    "replyStatus": "answered"
  },
  "trace": {
    "strategy": "fixed",
    "fallbackReason": "P5 forced capability probe failure",
    "rounds": 0,
    "stopReason": "fallback",
    "replyStatus": "answered"
  },
  "personaReplyCount": 1
}
```

## Regression Tail

标准：Architecture 04 §11 gates remain covered.

命令：
```bash
npx -y pnpm@9.15.4 contracts:check
npx -y pnpm@9.15.4 provider-surface:check
npx -y pnpm@9.15.4 db:check
npx -y pnpm@9.15.4 deepagent-runtime:check
npx -y pnpm@9.15.4 worker:check
npx -y pnpm@9.15.4 api:check
npx -y pnpm@9.15.4 web:check
```

输出摘录：
```text
contracts: 1 file, 9 tests passed
provider-surface: 1 file, 8 tests passed
db:check parity ok (29 tables); 9 files, 56 tests passed
deepagent-runtime: 4 files, 15 tests passed
worker: 1 file, 31 tests passed
api: 1 file, 48 tests passed
web: Next build compiled successfully
```

标准：repo-wide required gates.

命令：
```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check
```

输出摘录：
```text
typecheck: tsc --noEmit passed
test: 48 files, 314 tests passed
lint: eslint . --max-warnings=0 passed
git diff --check: no output
```

标准：production-path hard scan has zero mock/stub/fake and TODO-style implementation markers.

命令：
```bash
rg -n "mock|stub|fake" apps/worker/src packages/deepagent-runtime/src --glob '!*test*' --glob '!**/__fixtures__/**'
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps/worker/src packages/deepagent-runtime/src --glob '!*test*' --glob '!**/__fixtures__/**'
```

输出摘录：both commands returned no matches.

Test-only boundary mocks/fakes:
- `apps/worker/src/queue-runtime.test.ts` uses fake provider/model boundaries only for external provider/capability failure and queue classification assertions.
- `packages/deepagent-runtime/src/*test.ts` uses scripted model/provider boundaries only for external LLM behavior, tool error, max-round, and fallback tests.

标准：module READMEs and UI matrix updated.

Evidence:
- `apps/worker/README.md`: default LangChain runtime, fixed kill switch, preflight, and LangChain trace invariants.
- `apps/web/README.md`: P5 Playwright script and Trace Chat agent metadata/fallback-rate UI.
- `packages/deepagent-runtime/README.md`: LangChain runtime split and signal fixtures from P3/P4 remain current.
- `packages/provider-surface/README.md`: prompt/tool descriptions from P4 remain current.
- `docs/logs/postman/README.md`: versioned P5 Postman collection listed.
- `docs/persona_memory_v10/ui/screen_to_contract_matrix.md`: Trace Chat strategy/rounds/stop/fallback/fallback-rate fields listed as Product API-backed read-only data.

## Unmet Items

No unmet automated acceptance item remains. Manual context-quality review for the long-history answer is explicitly noted above; the browser assertion proves the answer used the seeded code and the trace proves `get_chat_history_block` was called.

---

## Addendum（2026-07-03 评审修复）

P4 报告 Manual Checks 中的"10 条 trace topicHint 语义抽查"跟进项已认领并闭环：
见 `report/p4-followup-topichint-sampling-20260703.md`（10 条真实 provider trace，
结构断言 10/10 通过，人工语义判定贴切 9/10；1 条 prompt 规则改进建议与 1 条话题
检索召回观察项已记录）。另：评审补充的固定策略等价性修复见 P3 报告 Addendum，
既有断言改动清单见 P2 报告 Addendum。
