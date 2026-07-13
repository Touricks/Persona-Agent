---
type: feat
scope: trace
layers: [contracts, db, api, worker, web, infra]
status: completed
date: 2026-07-13
---

# 101 — Workspace 全模型调用可观测性基线：技术方案

> 状态：已完成。S0--S6、全仓 gates、隔离 runtime/storage/provider 证据与最终独立 reviewer 双轴验收均通过。本文是执行与证据索引，不实现 A/B assignment/流量/UI，也不包含 TXT/JSONL prompt export。

## 0. 运行上下文、授权与真值

- 执行时唯一工作目录：`/Users/carrick/.codex/worktrees/d064/person-agent`
- 执行分支：`codex/chat-098-099-port-d064`
- 合并记录：task `df177b29` → main compatibility `2141b5aa` → merge `22c17098`。
- 产品/验收真值：[product-design.md](product-design.md)。它锁定“Trace 是只读模型交互观测台”、canonical routes、model-only 主视图、input/output 展示边界、1440×900 / 390×844 和 Browser 状态矩阵。
- 当前架构约束：`docs/core/decisions/ADR-007-trace-console-read-only.md`、`docs/core/techstack/07-trace-console-local-workspaces.md`、`docs/core/architecture/security.md`、`docs/core/testing/test_strategy.md`、`docs/core/techstack/09-testing-quality-gates.md`。
- Bytedancehack 只作反例/模式参考：其 `trace-sink.ts` 是 Postgres 可查询事件 + LOCAL JSONL mirror + S3 每事件 immutable JSON；`docs/core/architecture/backend.md` 明确写 S3 **不 append/overwrite JSONL**。本方案不复制其业务 schema。

Routing Decision:

- 当前任务类型：已授权的跨 package/DB/API/UI 技术方案。
- 是否需要 grill-style 问题：否；关键产品边界已由 product-design 锁定。
- docs/core 已随 S0--S6 同步为当前架构、产品、测试和验收真值。
- 实现闭环：executor → 独立 reviewer；产品代码只由 executor 修改。
- TS Advisor Review：未另开；沿用现有 TypeScript monorepo、Drizzle、Fastify、ArtifactStore 边界。
- 当前 readiness：完成；全仓 regression gates 与最终 reviewer 均已接受。

## 1. 目标、范围与非目标

### 1.1 用户锁定目标

每一次**代表某个 workspace 发出的 provider/model request attempt** 都必须能被受权操作者按 `startedAt` 看到：实际已脱敏 input、output、开始/完成时间、耗时、token usage、model、provider surface 与实际 reasoning/thinking/max-output 参数。失败与重试各自独立成事件；capability probe 没有 workspace，不伪装成 workspace 模型调用。

MinIO 必须发布 workspace 级 key：

```text
${workspaceId}/trace/events.json
```

Trace 主视图只显示模型交互。Import、binding、candidate/merge/version/head、Profile Build workflow state、Chat 业务状态、queue/worker、generic issue 等不再出现在该 timeline、filter、metric 或 detail pane；若要保留，另行设计 `/workspaces/:workspaceId/operations`，不属于 101。

### 1.2 覆盖面

| 调用来源 | 101 覆盖方式 |
|---|---|
| Persona Chat retrieval loop（每轮） | 通用 context + `ArkResponsesClient` transport seam；origin=`persona_chat.retrieval_loop`。 |
| Persona Chat final reply | 同一通用 seam；origin=`persona_chat.final_reply`。 |
| Profile Build extraction（fixed / LangChain） | profile-build job 以 workspace/run/section 包住 provider 调用；origin=`profile_build.extraction`。 |
| Profile merge | merge service/context 包裹；origin=`profile_build.merge`。 |
| Chat session summarization | transcript-import job 包裹 `ArkChatSessionSummarizeProvider`；origin=`chat_session.summarize`。 |
| 未来注册 provider surfaces | 每一 provider boundary 显式建立 workspace context；CI inventory test 比对 `providerPromptTemplates`/provider constructors 与 context coverage。 |

不覆盖：embedding/Qdrant、纯 deterministic 工具、queue 生命周期、API capability probe、无 workspace 的 startup/provider health。它们可另有 system-scope/operational logging，不能写入任一 workspace 的 `events.json`。

### 1.3 与 098/099 的关系

原 098/099 是两个需要独立验收的 Chat 功能/运行时切片；按最终编号裁决，它们的实现记录以 [101-A](retrieval-prompt-zh.md) / [101-B](retrieval-partial-continuation.md) provenance 收进本目录，不再占用独立任务编号。两项真实 provider 验收仍是 S5 prompt v1 reset 的硬前置，且其后生成的 v1 event 是 101 最终放行所需的一类证据；但它们本身仍不证明 Profile Build/merge/summarize 已观测，也不证明 `events.json` 并发协议正确。101 的 observability 切片没有重新设计两项行为，只在同一合并批次收口其已接受结果。

## 2. 现状审计与缺口

| 层 | 当前事实 | 101 缺口 |
|---|---|---|
| Transport | `ArkCallTraceEvent` 只有 `durationMs`、request/response/error/context（`packages/ai/src/client/trace.ts:3-15`）；`ArkResponsesClient` 是共享 transport。 | 没有真实 dispatch `startedAt`/`completedAt`；需在请求即将 `fetch` 前和所有 terminal path 捕获。 |
| Attribution | `apps/worker/src/provider-call-context.ts` 的 ALS 仅有 chat `workspaceId/sessionId/userMessageId/nextSeq`。 | Profile extraction/merge/summarize 无 workspace context，当前 hook 跳过。 |
| Capture | `provider-model-call-trace-hook.ts` 写 `persona_chat_model_call_refs`，full mode 写 chat-special object；object 失败仅生成 dangling ref。 | Chat 专表、chat key、`callKind` 二分法均无法成为全 workspace 模型调用真值；没有 snapshot retry/projector。 |
| Worker wiring | `dev-worker.ts` 仅将 hook 注入 Chat retrieval/final reply；Profile providers 仍只带 local JSONL hook。 | 所有 provider boundary 必须复用同一个 workspace event recorder。 |
| Persistence | `persona_chat_model_call_refs` 用 `createdAt` 近似时间、session/user FK；`provider_traces` 是 Profile Build 的另一条读取通道。 | 两套互相独立的观测读模型，不能按 workspace 聚合，也不能承载完整 input/output。 |
| Object store | `ArtifactStore.put()` 是完整对象覆盖，S3 adapter 没有 append/CAS（`packages/object-store/src/{types.ts,s3-artifact-store.ts}`）。 | 不能以 get→append→put 或并发 overwrite 实现事件日志。 |
| API/UI | `trace-console.ts` 与 `ProviderModelCallsSection.tsx` 是 chat 嵌套路由；`TraceConsoleWorkspaceView.tsx` 混合 import/build/chat/queue/worker/issue 时间线。 | 需 canonical workspace model timeline + detail contract/route；浏览器不可直连 MinIO。 |

## 3. 锁定架构决定

### D1 — 三层数据模型；S3 不是 append 真值

```text
provider request/response
  -> transport trace event (exact startedAt/completedAt; redacted bodies)
  -> workspace_model_call_events + capture outbox (Postgres durable index/dispatch truth)
  -> immutable per-call recovery/verification object (MinIO)
  -> per-workspace serialized projector
  -> ${workspaceId}/trace/events.json (materialized snapshot/read model)
  -> authorized API -> canonical Trace UI
```

1. **已批准 authority split**：`workspace_model_call_events` + capture outbox 是事件 metadata、顺序、授权查询和投影重试的写入真值；immutable object 是 recovery/verification copy；`events.json` 是 eventual canonical read snapshot。三者职责固定，不再作为 open decision，也不是 `persona_chat_model_call_refs` 的扩展。
2. 每一完整、服务端脱敏后的 input/output 既进入 outbox 的 logical record，也写一份 immutable recovery/verification copy：`${workspaceId}/trace/model-calls/${modelCallId}.json`。该 per-call object 禁止覆盖；重试只能校验同内容 hash，或创建新的 attempt/event id。它不是让 canonical snapshot 只存引用的替代物。
3. `${workspaceId}/trace/events.json` 是用户指定、由 DB index/outbox logical record 驱动的 workspace materialized snapshot。其**每个仍被保留的 event 都必须直接内嵌完整、服务端脱敏后的 input/output logical record**；它是 MinIO 的 canonical workspace read artifact，**不是并发 append 或事务真值**。一致性为 eventual。
4. S3/MinIO 单对象没有原子 append：禁止 read-modify-write JSON/JSONL、禁止多 writer 直接 put `events.json`、禁止宣称 Bytedancehack 做过 S3 JSONL append。其 LOCAL `appendFile` 只适用于单机 mirror；S3 使用 per-event immutable object。

### D2 — 快照投影协议、并发与崩溃恢复

1. transport 只能把 terminal event 交给有界的 capture coordinator，不能 await payload object 或 snapshot projector；coordinator 再以短时、隔离的 capture transaction 持久化 `workspace_model_call_events` metadata 与 `workspace_model_call_capture_outbox`（redacted logical record 待投影、idempotency key=`modelCallId`）。若单个 redacted record 超过 ADR 批准的 event-size limit，事务只保留带 `capture_size_limit_exceeded`、startedAt/model/surface/measuredBytes/limit 的 observability-failure metadata，明确 `noCompleteRecordRetained=true`，不把 body 截断后冒充 retained event。入队/持久化异常被吞并且记录结构化 `model_call_capture_enqueue_failed` 日志、metric 与 capture-health；不让 provider response、job 或 Chat reply 失败，也不得把未持久化 event 伪装为已观测。
2. capture transaction 保存可投影的完整 redacted logical record；capture worker 对其写 immutable per-call recovery/verification copy，并将 copy hash/key 回填 DB。copy 写失败标记 `payload_missing` + retryable outbox 状态和 last-error redaction，但不得用其他调用内容补齐。snapshot projector 仍以 DB/outbox 中的 logical record 为输入，不能退化成只投影 payload reference。
3. 每个 event commit 或 payload 状态变更都 `upsert workspace_model_call_projection_jobs(workspaceId, desiredEpoch)`。projector 取得 `pg_advisory_xact_lock(hashtext(workspaceId))`（或在 ADR 中给出同等、已实测的 single-writer lease），按 `startedAt ASC, modelCallId ASC` 查询 stable DB events。
4. projector 先写 immutable generation：`${workspaceId}/trace/events.generations/${generation}.json`，随后完整 `PutObject` 覆盖 `${workspaceId}/trace/events.json`，最后更新 DB projection state（generation, checksum, updatedAt, projected epoch）。单次 Put 只暴露完整新 object；锁阻止双 writer lost update。
5. 崩溃在 generation 写前：旧 snapshot 保留；在 canonical put 后、state 更新前：下一 job 可 idempotently 以相同/新 generation 重投影；任一 DB/outbox truth 未丢失。snapshot put 失败使 job 保持 retryable/visible failed；API metadata timeline 必须携带 canonical availability，detail 不能为尚未成功投影的 event 伪造完整记录。
6. 每次 projection 必须从 DB/outbox 取出**所有仍在 snapshot retention 内且拥有完整 record** 的 events，并把每个完整服务端脱敏 logical record 直接写进 `events.json`；禁止 newest-N/window 截断、禁止以 payload reference 代替 body。projector 在序列化/Put 前按 ADR 的 `maxCanonicalSnapshotBytes` 校验完整候选 generation：超限时写可重试的 `capture_size_limit_exceeded` projection failure（含 candidate range/count/bytes/limit），保留 DB/outbox 真值与上一份完整 canonical snapshot，**不得发布删减过的 canonical object**。API/UI 必须显示 snapshot 已滞后及不可用的时间范围、事件数量和原因；每个单-call size failure 也必须作为 failed/incomplete observability row 显示其 measured size/limit 和 `noCompleteRecordRetained`，而不是显示为成功或 metadata-only retained event。若启用 retention，ADR 必须定义 cutoff、metadata/payload/snapshot 删除顺序和用户可见的 `retention_expired` 范围/数量/原因；API cursor 只能返回仍可用的事件，不能把失效内容伪装为查询空结果。

### D3 — 正确的时间、内容与完整性语义

- `startedAt`: transport 在发出实际 HTTP request 前立即取 UTC clock；不是 DB `created_at`。
- `completedAt`: 成功、HTTP error、parse error、transport error的 terminal finally 时取 UTC clock；`durationMs = completedAt - startedAt`，保留 provider measured duration 若有但不替换本字段。
- `requestBody`/`responseBody`：只记录实际已发送的 redacted body / 实际 provider body；不得仅导出 prompt registry 模板或前端重组。
- required metadata：event id, workspace id, origin, provider/model, endpoint, surface/kind, `promptTemplateId`、`promptVersion`、`contentHash`、`experimentArm`、prompt contract/supply-layout identity、started/completed, status, duration, capture state。optional：HTTP/provider status/id、policy/response schema、usage token tiers、reasoning effort/thinking/max tokens、context ids。
- `failed` event 要保留完整可用 input、sanitized error、无 fabricated output。provider 自身声明 `incomplete` 时，事件仍完整记录实际 received body，并通过 `providerStatus` / `finishReason` 表达上游响应不完整；只要实际收到的 body 被完整捕获，capture state 就是 `complete`，不得复用 storage-level `truncated` 状态并隐藏可观察内容。不得为了 object 容量截断 retained event；容量问题只能走 `capture_size_limit_exceeded`、保留旧 snapshot 的失败路径。`payload_missing`/`payload_expired` 仅表示 recovery copy 不可用；它们不能降级一个当前 retained `events.json` record 的直接 input/output，也不等于成功。
- **已批准授权边界**：现有 authenticated `requireWorkspaceOwnedByUser` 足以读取 sensitive effective input/output；不新增 owner/debug capability。prompt/persona/user/model content 对该 workspace owner 可见，但 server 必须在 capture 前、以及任一 API response 返回前再次去除 API key、Authorization/Cookie、provider credential、connection string、env secret（含 `*api*key*`/secret/token、environment dump、data URL）；Web 永不承担安全红线。

### D4 — 通用归属 context

以新的 `WorkspaceModelCallContext` 替换 chat-only `ProviderCallContext`：

```ts
type WorkspaceModelCallContext = {
  workspaceId: string;
  origin: {
    kind: "persona_chat.retrieval_loop" | "persona_chat.final_reply" |
      "profile_build.extraction" | "profile_build.merge" | "chat_session.summarize" | "future";
    profileBuildRunId?: string;
    sessionId?: string;
    userMessageId?: string;
    section?: string;
    attempt?: number;
  };
  nextAttempt(): number;
};
```

它仍使用 `AsyncLocalStorage`，但只为 workspace-owned operation 建立 scope。provider adapter 的静态 `traceContext` 继续提供 surface/prompt/schema/policy；hook 将两者合并。无 context 的 capability probe 明确跳过 workspace capture，不能通过伪造 `workspaceId=system` 混入用户 timeline。

### D5 — Prompt v1 baseline reset 与不可变实验身份

1. **硬前置**：S5 开始前，098 与 099 必须分别有已接受的真实 provider completion evidence；仅 package check、mock 或 Chat 样本不能授权重置。S1–S4 可先落基础设施，但 101 最终放行必须在 v1 cutover 后看到至少一个 Chat 与一个 non-Chat 的 v1 event。
2. executor 先建立受测试约束的 provider-prompt inventory：逐个列出 `providerPromptTemplates`、registry/config entry、worker provider constructor 与实际 effective prompt builder，记录 `providerSurfaceId`、当前 effective content、tools、model parameters、policy、response schema、supply layout 和消费者。inventory 缺项即阻断 S5，不能以“仅 Chat prompt”代替全覆盖。
3. 对 inventory 中每个**当前 effective** prompt，冻结 byte-equivalent content 为 canonical `v1`，计算 `contentHash`；清除不再当前的 template/registry/retired 引用，并同步 active-version、config、tests、README/docs。此为 lineage reset，不得改变 prompt 内容、工具面、模型参数、supply 或 schema 行为。
4. 重标前必须审计并消除所有以 `promptVersion` 字符串驱动 runtime/supply/schema 行为的分支；尤其 persona final reply 当前 v4 四层 supply 必须提取为独立、命名的 `promptContractId`、`supplyLayoutId`、`responseSchemaId`（以及需要时 policy identity）。重标为 v1 后，这些独立 identity 保持原 effective behavior；禁止简单 rename `v4 -> v1` 后误走旧版本条件分支。
5. 后续实验只从 immutable `v2+` 开始，且每个调用持久化 immutable `experimentArm`；未分配时一律为 `baseline`。`AI_PROMPT_OVERRIDES` 只是受控的本地/运维 override 输入，**不是** per-call A/B assignment：它不得决定流量、不得伪造 arm，effective content 仍须计算并记录真实 hash/identity。
6. 101 只记录/展示 experiment identity；不实现 A/B assignment、allocation、experiment management UI、prompt editor 或 export。

### D6 — runtime health：liveness、readiness 与真实对象存储探针

1. `/api/system/health` 保持轻量的进程 liveness；verbose 可展示依赖摘要，但不能把它改名为 readiness 或要求每次请求写 MinIO。
2. `/api/system/ready` 是部署/验收 readiness：当 101 trace capture 启用时，必须同时聚合 API 依赖、MinIO/object-store readiness 和 worker writer readiness（capture coordinator/outbox/projector 可接收并可重试），任一未就绪须明确失败原因。
3. 新增或扩展非破坏 MinIO R/W/D canary：生成唯一临时 key，put 指定 bytes、**get 并校验 body 与 SHA-256**、delete，再验证删除；任何 delete failure 都是可见 unhealthy/cleanup-failed 状态，不得静默。可由启动/周期 probe 缓存有时效状态，避免每次 health 请求产生高成本写对象；S6 仍须亲自运行一次完整 canary。
4. `pnpm local:provider:check` 继续独立验证 external provider，不能被 health/ready 或 MinIO canary 替代。最终 runtime 证据严格依次为 API ready → worker writer ready → MinIO R/W/D canary → provider healthy。

## 4. 合同与 `events.json` 草案

### 4.1 DB/API 规范化 event（metadata）

```ts
type WorkspaceModelCallEvent = {
  modelCallId: string;
  workspaceId: string;
  origin: WorkspaceModelCallContext["origin"];
  attempt: number;
  provider: "ark" | string;
  modelRef: string;
  endpointPath: string;
  providerSurfaceId?: string;
  promptTemplateId: string;
  promptVersion: "v1" | `v${number}`;
  contentHash: string;
  experimentArm: "baseline" | string;
  promptContractId: string;
  supplyLayoutId: string;
  policyVersion?: string;
  responseSchemaId?: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  status: "succeeded" | "failed";
  httpStatus?: number;
  providerStatus?: string;
  providerResponseId?: string;
  tokenUsage?: { inputTokens?: number; outputTokens?: number; reasoningTokens?: number; totalTokens?: number };
  parameters: { reasoningEffort?: string; thinkingType?: string; maxOutputTokens?: number; stream?: boolean };
  capture: {
    state: "payload_ready" | "payload_missing" | "payload_expired" | "capture_size_limit_exceeded";
    payloadKey?: string;
    payloadSha256?: string;
    payloadBytes?: number;
    redactionVersion: "model-call-redaction.v1";
  };
  captureFailure?: {
    code: "capture_size_limit_exceeded";
    measuredBytes: number;
    limitBytes: number;
    noCompleteRecordRetained: true;
  };
  error?: { code?: string; message: string };
};

// Only complete captures of the actual request/received response enter events.json.events[].
type WorkspaceModelCallSnapshotEvent = Omit<WorkspaceModelCallEvent, "capture"> & {
  capture: {
    state: "complete";
    completeRecordSha256: string;
    redactionVersion: "model-call-redaction.v1";
    recoveryCopy: { state: "ready" | "missing"; sha256?: string };
  };
  input: {
    instructions?: string;
    messagesOrStructuredInput: unknown;
    tools?: unknown[];
    parameters: WorkspaceModelCallEvent["parameters"];
  };
  output?: { response?: unknown; modelToolCalls?: unknown[] };
  providerResult?: { responseId?: string; finishReason?: string; httpStatus?: number };
};
```

`workspace_model_call_events` 应以 `(workspace_id, started_at DESC, id DESC)` 索引 timeline，以 `(workspace_id, id)` 授权 detail；保留 origin JSONB + typed searchable columns（model, surface, status, timestamps）。capture outbox 保存服务器脱敏后的 logical record，供 worker 生成 canonical snapshot；一般 list DTO 仍只返回 metadata，绝不直接暴露 object-store key/body。

### 4.2 指定 key 的 materialized snapshot

```json
{
  "schemaVersion": "workspace-model-call-events.snapshot.v1",
  "workspaceId": "workspace_123",
  "generation": 42,
  "consistency": "eventual",
  "updatedAt": "2026-07-12T10:00:03.000Z",
  "order": ["startedAt:asc", "modelCallId:asc"],
  "availability": {
    "snapshotState": "current",
    "retention": {
      "unavailableCount": 0,
      "reason": null
    }
  },
  "events": [
    {
      "modelCallId": "mcall_01",
      "origin": { "kind": "profile_build.extraction", "profileBuildRunId": "run_1", "section": "dialogue_style", "attempt": 1 },
      "provider": "ark",
      "modelRef": "doubao-seed-2-1-pro-260628",
      "endpointPath": "/api/v3/responses",
      "providerSurfaceId": "profile.section.extract.v1",
      "promptTemplateId": "profile.section.extract",
      "promptVersion": "v1",
      "contentHash": "sha256:<effective-content-hash>",
      "experimentArm": "baseline",
      "promptContractId": "profile.section.extract.contract.v1",
      "supplyLayoutId": "profile.section.extract.supply.v1",
      "startedAt": "2026-07-12T09:59:58.120Z",
      "completedAt": "2026-07-12T10:00:01.420Z",
      "durationMs": 3300,
      "status": "succeeded",
      "tokenUsage": { "inputTokens": 1220, "outputTokens": 430, "totalTokens": 1650 },
      "parameters": { "reasoningEffort": "medium", "maxOutputTokens": 2048 },
      "capture": {
        "state": "complete",
        "completeRecordSha256": "<sha256>",
        "recoveryCopy": { "state": "ready", "sha256": "<sha256>" },
        "redactionVersion": "model-call-redaction.v1"
      },
      "input": {
        "instructions": "<redacted effective instructions>",
        "messages": [{ "role": "user", "content": "<redacted actual input>" }],
        "tools": [{ "type": "function", "name": "search_memory", "parameters": { "type": "object" } }],
        "parameters": { "reasoningEffort": "medium", "maxOutputTokens": 2048 }
      },
      "output": {
        "response": "<redacted actual provider response>",
        "modelToolCalls": []
      },
      "providerResult": { "responseId": "resp_01", "finishReason": "stop" }
    }
  ]
}
```

`events.json.events[]` 的 logical record 必含上述 `input`、`output`、`providerResult`（失败时为 sanitized `error`）以及 metadata；**不得只含 key/hash/reference**。immutable per-call object (`workspaceId/trace/model-calls/modelCallId.json`) 是同一 logical record 的 recovery/verification copy，包含相同 metadata/body、hash 和 redaction version；它从不携带 headers、credentials、raw env 或任意 DB join。

### 4.3 Server-only API / Web contract

New GET-only contract, after `requireWorkspaceOwnedByUser`:

```text
GET /api/workspaces/:workspaceId/trace/model-calls?cursor=&limit=&status=&modelRef=&providerSurfaceId=&from=&to=
GET /api/workspaces/:workspaceId/trace/model-calls/:modelCallId
```

- list returns cursor-paginated metadata, default `startedAt DESC, modelCallId DESC`; no full input/output. It always returns a workspace-level `availability.detail.retention = { reason, unavailableCount, range? }`: after cleanup it is the body-free lifetime accumulator, and it never carries a model-call ID/hash/body. `status`, `modelRef`, and `providerSurfaceId` are exact filters; `from`/`to` are inclusive ISO `startedAt` bounds, `from <= to`; an opaque cursor is bound to the normalized filters and mismatch is `TRACE_CURSOR_FILTER_MISMATCH` 400.
- availability uses the persisted desired epoch timestamp: `<60s` behind is `pending`, `>=60s && <15m` is `stale`, and `>=15m` or a terminal collision/capacity fault is typed `failed`; a retry must not restart this clock. The list retains the retention aggregate in every one of those states.
- detail verifies workspace and event id, then server reads the retained logical record from the current canonical snapshot/read model and returns redacted Input/Output + metadata; immutable per-call copy only verifies/recovers the same record, never becomes a different truth. `capture_size_limit_exceeded`, canonical object missing/invalid/scope mismatch, or a canonical record mismatch returns a typed availability with `record` omitted and no content. A real metadata event may be marked `retention_expired` only from its own known `startedAt` and the canonical retention condition; otherwise it is `canonical_snapshot_record_unavailable`, not guessed expiry.
- After cleanup the metadata is deleted. The route must return 404 `WORKSPACE_MODEL_CALL_NOT_FOUND` for both a deleted ID and an arbitrary unknown ID, because the accumulator intentionally retains no IDs/hashes. After ownership passes, the typed error's optional `context.traceAvailability` contains only the same workspace aggregate as list; it must not assert that the requested ID expired. `401/403` and cross-workspace calls do not receive this context. MinIO URI/key and object-store credentials never reach browser.
- clean cutover deletes/stops existing `/trace/chat/...` and `/trace/profile-build/...` Trace read routes and their compatibility redirects. They are not retained as fallback entry points, and no legacy Trace source is queried by the new API.

## 5. UI realization boundary

Executor must replace the mixed `TraceConsoleWorkspaceView` timeline with product-design's canonical model-call timeline at `/workspaces/:workspaceId/trace`, and add `/workspaces/:workspaceId/trace/model-calls/:modelCallId`:

- list: start timestamp first; model/surface/**promptVersion + experimentArm**/status/duration/token metadata only; filters only time/status/model/surface; URL-addressable row navigation and cursor loading.
- detail: persistent bilingual sensitive-model-data notice; header/metadata exposes `promptTemplateId`、`promptVersion`、`contentHash`、`experimentArm`、contract/supply/schema identity；collapsible Instructions, Messages/structured input, Tools/runtime parameters, Model response/tool calls, Provider result/usage; provider-declared incomplete responses、payload-missing/failed are explicit.
- remove import/build/merge/version/chat-business/queue/worker/audit cards, metric strips, filters and default links from this primary view. Keep any later Operations/Audit scope separate.
- all visible copy is `t()` in `trace` namespace with `en` + `zh`; no literals in TSX. No editor/retry/replay/download action.
- visual gates are product-design's 1440×900 single timeline and >=960px two-column detail with bounded 480–560px panes; 390×844 stacked, wrap, keyboard and no page horizontal overflow.

## 6. File domains and serialized execution slices

All code writes go to executor. Slices overlap core capture/contract files and therefore are serial; reviewer independently reruns each gate and must not edit.

| Slice | File/domain scope | Owner | Preconditions / acceptance | Parallel |
|---|---|---|---|---|
| S0 — ADR and contract reset | New ADR; `docs/core/techstack/07-*`, security, testing, module README plans; retention/size, clean cutover, ownership, prompt and readiness policy. | tech-designer + product-designer | Record already-approved D1 authority and workspace ownership; specify remaining D2–D6 protocol, product route/state matrix, complete in-event rule, v1/health rules, Operations separation. No code. | No; authorizes all others. |
| S1 — transport and context | `packages/ai/src/client/{trace.ts,ark-responses-client.ts}`; worker `provider-call-context.ts`, provider constructors, `dev-worker.ts`, job handlers for build/merge/import/chat. | executor | Add started/completed timestamps, generalized context, every inventory surface coverage, explicit probe exclusion, prompt-identity handoff; deterministic-clock tests. | No; S2 depends on event shape. |
| S2 — durable event/capture/projector | `packages/contracts/src/trace-console.ts`; `packages/db/src/{schema.ts,migrations,workspace-model-call-*.ts}`; `packages/object-store`; worker capture/projector/outbox modules; READMEs. | executor | DB migration, complete logical-record outbox, immutable recovery copy, advisory lock, generation/canonical retry. Every retained `events.json` record embeds full redacted input/output + prompt identity; capacity failures retain old snapshot and are visible/retryable. | No; source of clean API. |
| S3 — clean API cutover | `apps/api/src/{routes/trace-console.ts,trace-console-service.ts,system-*.ts,...}`; contracts/API tests; old Trace services/routes/consumers. | executor | New canonical list/detail with workspace ownership and response redaction; canonical-stale/size/retention envelopes. Stop/delete old Chat/Profile Trace writers, nested read routes and compatibility redirects; no backfill. Consumer scan alone decides old-table physical drop, never a new Trace source. The recorded scan covers tables/objects/API/Next/web/worker/contracts/tests/docs plus package scripts, `scripts/**`, `apps/web/scripts/**`, root README and module READMEs; each hit records `remove`/`replace`/`inert-history`, path, owner, and execution status. A S4-deferred web page is `replace`, never falsely `removed`/`inert-history`; S3 cannot claim UI or Browser completion for it. Add health/ready contract and canary status. | No; UI depends on DTO. |
| S4 — canonical model-only Trace UI | `apps/web/src/trace/**`, trace routes/proxies, i18n en/zh, module README. | executor | Remove old mixed timeline and nested compatibility UI/routes; canonical timeline/detail with prompt version/arm chips and full identity metadata; all product states, `t()` bilingual. | No; supersedes same UI files. |
| S5 — prompt v1 baseline reset | Registered prompt surfaces under `packages/ai/src/prompts/**`, registry/active-version/config/test/docs; worker adapters and README inventories. | executor | **Requires accepted 098 + 099 real-provider evidence.** Inventory every effective prompt, preserve byte-equivalent current effective content as v1, separate contract/supply/schema identities from version branches, then physically remove every non-current prompt source/export/config/test fixture from the repository (not only its references); update tests/docs and emit v1/baseline events. No A/B assignment/UI. | No; final release depends on it. |
| S6 — d064 runtime/reviewer acceptance | No product edits. Correct d064 API + worker + MinIO + provider stack; health/ready/canary commands. | reviewer | In order: API `/api/system/ready`, worker writer readiness, unique-key MinIO R/W/hash/delete canary, then `pnpm local:provider:check`; run matrix/Browser gates. Verify Chat + non-Chat v1/baseline events are complete/redacted in `events.json`, generation/recovery and size/retention states. | No. |

### S3 clean-cutover and retention decisions

1. Introduce `workspace_model_call_events`; do **not** mutate `persona_chat_model_call_refs` into a generic table and do **not** backfill it, `provider_traces`, or prior per-call artifacts.
2. On clean cutover, stop/delete old Chat/Profile Trace writers, nested Trace read routes and compatibility UI/redirects. Canonical workspace model-call routes are the sole 101 Trace surface. Consumer scan decides whether old tables can be physically dropped; if retained, they are inert history, never a second truth or parallel read source.
3. New Trace shows only new-schema events. No legacy fidelity mapping or partial timeline row is manufactured.
4. Retention deletion is asynchronous and observable. Before deleting a complete record, projector must publish a generation whose `availability.retention` exposes expired range/count/reason; then delete recovery copy and DB body per ADR. Never delete `events.json` before DB state denotes generation; rollback restores prior generation and requeues projection; it does not replay provider calls.
5. S3 contract tests must prove: filtered cursor list and filter-bound cursor rejection; the 60-second stale and 15-minute failed cutoffs without retry-clock reset; list visibility of the body-free accumulator after cleanup; metadata-present canonical absence/mismatch returns a no-record typed availability; and a deleted/unknown ID is 404 with aggregate context but never an individual `retention_expired` assertion. The consumer scan must include root/package/web scripts and classify S4-deferred pages honestly; it is not S4 Browser evidence.

## 7. Test matrix and acceptance gates

| Layer | Required proof |
|---|---|
| Transport unit | deterministic `startedAt` immediately before fetch and `completedAt` in every success/failure path; actual request/response passed; capture-before and response-before-return secret redaction. |
| Context/prompt unit | Chat retrieval/final, extraction, merge, summarize produce correct workspace/origin/attempt; probe/no-context produces no workspace event. Inventory proves every provider surface emits `promptTemplateId`/`promptVersion`/`contentHash`/`experimentArm`; no promptVersion string selects supply/schema/runtime behavior. |
| DB/outbox unit | idempotent event id, complete redacted logical record or explicit per-event `capture_size_limit_exceeded` failure (never clipped body), recovery-copy retry state, projection job coalescing, workspace index/cursor order. |
| MinIO integration | multiple concurrent workspace events; same-workspace projector lock; two workspaces parallel; crash before/after canonical put; retry produces complete `events.json` with direct input/output in every retained event, no partial JSON/lost event; immutable recovery-copy collision/hash behavior. |
| Projector/growth | deterministic `startedAt,id` order, generation checksum, all retained records embedded without newest-N windowing, retention availability/tombstone and rollback to prior generation; candidate-size exceed records `capture_size_limit_exceeded`, retains old canonical snapshot, and never publishes a partial replacement. |
| API/clean-cutover/auth | list filters/cursor; detail lazy read of canonical logical record; ownership permits sensitive content; 401/403/cross-workspace denial has no content; response redaction second pass; old nested Trace routes/writers do not remain and no legacy source is read. |
| Prompt v1 | After 098/099 real-provider acceptance, inventory snapshot verifies byte-equivalent v1 content, content hash, baseline arm, physical removal of every non-current prompt source/export/config/test fixture (with no compatibility fallback), active/config/test/docs cleanup, and final-reply supply contract/layout/schema behavior parity under v1. |
| Health/readiness | `/api/system/health` liveness remains cheap; `/api/system/ready` fails if trace-enabled MinIO or worker writer is unready; cached probe freshness/cleanup-failed status is explicit. Unique-key MinIO canary proves put/get/body+SHA-256/delete/absence; provider check remains independent. |
| Web unit | model-only home (negative asserts for old cards and nested compatibility routes), prompt version/arm chips and detail identity, loading/empty/succeeded/failed/provider-incomplete/capture-size/retention states, i18n, keyboard collapse/focus. |
| Browser | correct d064 checkout listener; login using test account without recording password; 1440×900 + 390×844; after v1 cutover, Chat + Profile Build/merge real provider examples with complete redacted v1/baseline identity in canonical event, explicit capture-size and retention-gap states, no horizontal overflow. |
| Regression | `pnpm ai:check`, `pnpm worker:check`, `pnpm typecheck`, `pnpm lint`, relevant db/api/web checks, full `pnpm test`, `git diff --check`. |

External Provider Gate is mandatory before S1, S5 and S6: inspect `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, `TEXT_API_KEY` presence without printing values, then run `pnpm local:provider:check`. Provider missing/unhealthy/unauthorized pauses runtime work—health/ready and MinIO canary cannot substitute real provider evidence.

For Browser work, first compare :3000/:8787/worker listener CWD to this GOAL worktree. If another worktree owns them, do not stop/reuse it; coordinate a safe d064 stack. Browser Developer/network evidence is permitted only after the checkout-match gate. Module README discipline applies to every direct `apps/`/`packages/` module changed in S1–S4.

## 8. Explicitly rejected alternatives

| Rejected | Reason |
|---|---|
| Append directly to S3/MinIO `events.json`/JSONL | No atomic append; concurrent read-modify-write loses events and corrupts ordering. |
| Make `events.json` the sole transaction database | Object store cannot provide the required query/index/authorization/outbox semantics. |
| Store metadata/payload reference only, or newest-N-window `events.json` | Violates the product record: every retained event must directly contain its complete server-redacted input/output; capacity must fail visibly or use an approved complete-record partition design. |
| Extend only `persona_chat_model_call_refs` | Excludes Profile Build/merge/summarize and forces null/fake Chat foreign keys. |
| Keep two new live event writers and union in UI | Produces duplicate/contradictory timeline truth and non-deterministic pagination. |
| Use `createdAt` as started time | It measures DB insertion, not request start. |
| Frontend reads MinIO/payload URLs directly | Bypasses workspace authorization and leaks storage topology. |
| Reconstruct input/output from registry or business tables | Does not preserve the effective request, loses dynamic persona/input, and rewrites history. |
| Backfill/compatibility-read old Chat or Profile Trace artifacts | Current release is a clean cutover: old events lack the new complete-record and prompt-identity contract; parallel reads would recreate contradictory truth. |
| Rename prompt v4 to v1 while retaining version-string runtime branches | Alters final-reply supply/schema behavior invisibly; version lineage and behavior contracts must be independent. |
| Rebrand liveness health as readiness or write MinIO on every health request | Hides writer/object-store readiness or turns cheap liveness into an expensive destructive dependency. |
| Make Trace persistence fatal to provider/job response | Violates best-effort observation and makes observability an availability dependency. |
| Hide old non-model cards but retain filters/default links | Leaves a competing Trace IA and violates product boundary. |
| Treat 098/099 pass as 101 pass | They cover one Chat behavior only, not all workspace provider calls or snapshot protocol. |

## 9. Docs/ADR updates and readiness

Implementation synchronized the dedicated model-call observability ADR and the following current-truth documents:

- `docs/core/techstack/07-trace-console-local-workspaces.md`: model-only canonical routes/data sources and clean cutover; deprecate mixed/legacy overview claims.
- `docs/core/architecture/security.md`: workspace ownership sufficient for authorized redacted effective request/output; capture-time and response-time redaction, no direct object access.
- `docs/core/testing/test_strategy.md` and `09-testing-quality-gates.md`: outbox/projector/MinIO concurrency, clean-cutover, prompt-v1, readiness/canary, auth/Browser gates.
- `docs/core/architecture/modules/chat.md`, prompt/module docs, `packages/ai/README.md`, `packages/db/README.md`, `packages/object-store/README.md`, `apps/worker/README.md`, `apps/api/README.md`, `apps/web/README.md`: prompt inventory, contract/supply/schema identities, ownership/consumer inventories after code changes.

Docs/Core Readiness Report:

- routing: implemented plan for the accepted model-only product boundary.
- product loop: accepted—authorized workspace owners observe persisted model attempts without mutation.
- core architecture decisions: D1--D6, sensitive-data authorization, size/retention, clean cutover, canonical-v1, and readiness responsibilities are current truth.
- gate status: S0--S6 accepted. 098/099 real-provider evidence preceded S5; d064 API/worker/MinIO/provider and real Chat/non-Chat v1 events preceded S6 Browser acceptance.
- remaining closeout: full repository regression gates and final independent reviewer only; no product-scope blocker remains.
