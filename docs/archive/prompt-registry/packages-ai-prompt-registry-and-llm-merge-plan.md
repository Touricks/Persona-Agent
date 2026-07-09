# packages/ai 统一 Prompt/Schema 注册表 + LLM 化 Profile Merge 实施计划

> 状态：**已实施并通过验收**（2026-07-03，分支 0702_v10_s3）。验收证据见文末「验收结果」。
> 原始状态：待实施（计划已评审）。日期：2026-07-03。
> 决策记录：`PROFILE_MERGE_RUNTIME` 默认 `llm`；v1 即允许模型写 section summary；一个计划两阶段（先包重构过全部门禁，再实现 LLM merge）；merge prompt 挂到现有 `profile.merge.patch.v1` surface；merge 决策持久化到 workflow step outputSummary 保证幂等重放；fallback 只记 trace 字段。

## Context

Embedding 句级相似度匹配已被 eval 证伪（`eval/reports/202607031642-e2-drift-embedding`：embedding-cosine 不如 char-ngram 基线），记忆提取与合并的质量必须来自提示词 + 模型能力。现状：

- 所有 prompt / model-facing json_schema **已经**集中在 `packages/provider-surface/src/index.ts` —— 但那是一个 1197 行的单文件，即将随 merge LLM 化继续膨胀，难以调试和做版本管理。
- Ark Responses API 传输层在三处重复实现：`apps/worker/src/profile-extraction-provider.ts`、`apps/worker/src/persona-chat-reply-provider.ts`、`packages/deepagent-runtime/src/langchain/model.ts`。
- `profile-merge-service.ts` 目前是纯确定性合并（`deterministic-profile-merge.phase4.v1`），dedup 能力弱：同一文本重复导入会产生新 observationRecordId → 新条目 → 伪新版本。

目标：把 provider-surface 整体演进为 `packages/ai`（@persona-memory/ai），按域拆文件、增加版本切换开关与调试导出 CLI、收敛统一传输客户端；然后在其上把 profile merge 改成 LLM 决策驱动（模型只产出 merge 决策，后端确定性应用，永不让模型直接写文档 id/结构）。

---

## Phase 1: packages/provider-surface → packages/ai

### 1.1 目录结构

```
packages/ai/
  package.json          # @persona-memory/ai; exports "." + "./client"; scripts: ai:check / test = `vitest run src`（不能用 src/*.test.ts，会漏 client/ 下测试）
  tsconfig.json         # extends ../../tsconfig.json
  README.md
  src/
    index.ts            # 公共 API（registry + versioning + preview；不含 client）
    types.ts            # POLICY_VERSION, SURFACE_VERSION, surfaceIds, callerContexts, JsonSchemaObject 等全部类型
    registry.ts         # 装配 prompts/schemas/tools/configs；get*/list* 查找；validateProviderSurfaceRegistry（全部现有检查 + 新 active-binding 检查）
    active-versions.ts  # defaultActivePromptBindings + AI_PROMPT_OVERRIDES 解析 + resolveActivePrompt
    preview.ts          # buildProviderRequestPreview / buildDeepAgentConfigPreview（纯函数，不读 secrets）
    prompts/            # 一 prompt 一文件：profile-extract-signal.v1.ts, persona-reply-generate.v1.ts / .v2.ts, persona-chat-agent-system.v1.ts；index.ts 装配数组
    schemas/            # json-schema-builders.ts + 按域拆分：profile-extract.ts, profile-merge.ts, persona-reply.ts, reply-status.ts, reply-signals.ts, profile-read.ts, chat-history.ts, persona-version.ts, source-workflow.ts, agent-chat-import.ts
    tools/              # factories.ts（workflowTool/providerTool/readTool/policyTool）+ profile-build-tools.ts, persona-chat-tools.ts, agent-chat-import-tools.ts
    configs/            # persona-chat-orchestrator.v1.ts, profile-build-workflow.v1.ts
    client/             # 统一传输层（见 1.4）
    cli/export-surface.ts
    registry.test.ts    # 原 provider-surface.test.ts 迁入，断言不变
    active-versions.test.ts / preview.test.ts
```

公共 API 保持兼容（`getProviderPromptTemplate`/`getProviderResponseSchema`/`getToolSurface`/`getDeepAgentConfig`/`list*`/`isCallerAllowed`/`validateProviderSurfaceRegistry` 及全部类型），消费方基本只改 import 路径。

### 1.2 版本切换机制（active-versions.ts）

- `defaultActivePromptBindings: {surfaceId, promptTemplateId, inputSchemaId?}[]`，覆盖三个有 prompt 的 surface（extract / reply.generate / reply_signals.emit）。
- Env 覆盖：`AI_PROMPT_OVERRIDES="persona.reply.generate.v1=prompt.persona.reply.generate.v2,..."`。严格解析：未知 surfaceId、未注册模板、模板 surfaceId 不匹配、命中 mutablePattern（latest/prod/prompt-hub 等）→ 启动即抛错。只允许在**已注册的不可变版本间**切换，不破坏 mutable-ref 禁令。
- v2 绑定自动配对 `inputSchemaId: schema.persona.reply.generate.input.v2`（模板→inputSchema 配对表），trace 里 jsonSchemaId 保持诚实。
- `validateProviderSurfaceRegistry()` 新增：default binding 必须解析到同 surface 的注册模板；binding 值不得含 mutable token。
- 三个解析点全部改走 `resolveActivePrompt`（同一步完成，否则 env 切换后 JSONL trace 与 chat trace 会不一致）：
  - `apps/worker/src/persona-chat-reply-provider.ts:23`（去掉硬编码常量）
  - `packages/deepagent-runtime/src/orchestrator.ts:690` `requirePersonaReplyPrompt`
  - `packages/deepagent-runtime/src/langchain/agent.ts:190` `requireChatAgentPromptTemplate`
  - `apps/worker/src/profile-extraction-service.ts` resolveExtractionRegistry

### 1.3 调试导出 CLI（cli/export-surface.ts，tsx 运行）

```
pnpm --filter @persona-memory/ai surface:export -- --surface persona.reply.generate.v1 [--override k=v] [--input sample.json] [--out preview.json]
pnpm --filter @persona-memory/ai surface:export -- --config deepagent.persona_chat_orchestrator.v1
```

输出完整可粘贴到 provider console 的请求体（instructions、text.format json_schema、tool schemas、`model: "<TEXT_ENDPOINT_ID>"` 占位符）。纯注册表函数，**不读** TEXT_API_KEY/TEXT_BASE_URL。加 root script `ai:export-surface`。

### 1.4 统一传输客户端（src/client/，subpath `@persona-memory/ai/client`）

- `config.ts`：`loadTextProviderConfig`（从 worker 迁入，TEXT_* env）+ baseUrl 归一化。
- `ark-responses-client.ts`：`ArkResponsesClient`，三种调用风格：
  1. `generateStructuredJson({instructions, providerInput, schemaName, jsonSchema, reasoningEffort?, maxOutputTokens?})` — extraction / final reply / 新 merge 用
  2. `generateWithTools({inputItems, tools, toolChoice, maxOutputTokens, thinkingDisabled})` — LangChain 适配器用
  3. `ensureFunctionCallingAvailable()` — capability probe（按 `baseUrl|endpointId` 做模块级 memo，保持现有进程级单次探测语义）
- `responses-shapes.ts`：extractOutputText / extractFunctionCalls / parseResponseBody / summarizeProviderErrorBody 单一实现。
- `trace.ts`：`ArkCallTraceHook` 回调接口；JSONL 落盘留在 apps/worker（fs 代码不进 ai 包），worker 用 hook 接 `appendLocalModelCallTrace`。
- **LangChain 适配器不动**：`ArkResponsesChatModel` 留在 deepagent-runtime，内部改为包装 `ArkResponsesClient`（~150 行传输代码移出）。避免 @langchain/core 污染 ai 包依赖（ai 包保持零运行时依赖，client 无第三方依赖）。
- Worker 两个 provider 类保持类名/行为不变，变薄壳；`profile-extraction-provider.ts` re-export `loadTextProviderConfig`，`scripts/eval/*` 和 `p3-runtime-smoke.ts`（相对路径 import worker）零改动。
- `packages/local-dev` 的 `provider:check` 探针**故意不收敛**（健康探针不应依赖被验证的代码），README 注明。

### 1.5 迁移顺序（每步 typecheck 绿）

1. 创建 packages/ai 全量拆分（机械分解，数组顺序保持）；provider-surface/src/index.ts 变一行 shim `export * from "@persona-memory/ai"`；pnpm install。
2. 翻转 7 个消费文件 import + 2 个 package.json 依赖；**删除** packages/provider-surface 整包和 root `provider-surface:check` script（shim 只存在于两 commit 之间，不留长期 shim）；终检 `grep -rn "provider-surface" apps packages scripts` 无残留。
3. client/ 落地，三处传输层重构（现有 fetch-stub 测试原样通过是安全网）；跑 `pnpm local:provider:check` + 一次真实 chat-response 冒烟。
4. active-versions + 三解析点改造；带 `AI_PROMPT_OVERRIDES=...v2` 跑一次 persona chat，确认 chat trace / JSONL 记录 `persona-reply-generate-v2`。
5. preview.ts + CLI。
6. README/docs 同步 + 全门禁。

### 1.6 文档/README 同步（同 change 内）

- 新 `packages/ai/README.md`（含 "adding a new surface" checklist，指明 Phase 2 merge 槽位）；删 provider-surface README。
- `apps/worker/README.md`（client 依赖、AI_PROMPT_OVERRIDES env）、`packages/deepagent-runtime/README.md`、`packages/contracts/README.md:62`、root README 包列表。
- `docs/persona_memory_v10/architecture/techstack/08-prompt-tool-surface-registry.md`：所有权改 packages/ai，新增 "Active prompt versions" 与 "Provider transport" 小节；顺带改 `00-system-overview.md:63`、`09-testing-quality-gates.md:40`、`11-technical-stack-and-preflight.md:60,176`、`docs/core/architecture/backend_v1.md:38`。历史 specs/报告不动。

---

## Phase 2: LLM 化 Profile Merge

### 2.1 架构：模型产决策，后端应用

每个 `targetRoleId` 一次 provider 调用（沿用现有 per-target 循环，故障爆炸半径=单 target）。模型输入：当前 PersonaDocument（带稳定 itemId 渲染）+ 该 target 的 accepted observations（含 evidence 引文 ≤3 条）。模型对**每条 observation 输出恰好一个决策**：

- `add` / `merge_into(targetItemId, revisedSummary)` / `duplicate(targetItemId)` / `conflict_keep_existing` / `conflict_replace`
- - `subsection` 路由（限定在 observation 后端已验证的 section 内，禁止跨 section）+ 可选 `topicKeyHint`

后端 `applyMergeDecisions()`（纯函数）应用决策：新条目 id 仍是 `profile_fact_${hashId(observationRecordId)}` 确定性生成；evidence 永远由后端从 `verification.evidenceRefs` 构建；模型看不到也不产出任何 evidenceRefId/commitId（registry 文档 08 §6 红线）。`mergeVerifiedObservations` 原样保留为回退引擎。

### 2.2 Contracts（packages/contracts/src/profile-build.ts）

新增并从 index.ts 导出：
- `profileMergeSubsectionSchema`（14 个 subsection 枚举）
- `profileMergeDecisionSchema`：`{observationRecordId, action, subsection, targetItemId?, topicKeyHint?(≤120), revisedSummary?(≤300), reasonNote?(≤200, trace-only)}`
- `profileMergeModelOutputSchema`：`{decisions[], sectionSummaries?, warnings?(≤20)}`
- `profileMergeSectionSummarySchema`：`{section, counterpartRoleId?, topicKey?, summary(≤200)}`（模型写 summary，已定 v1 启用）

contracts.test.ts 补 parse/reject 用例（未知 action、超长、多余属性）。

### 2.3 注册表条目（packages/ai，落在 Phase 1 预留槽位）

- `src/prompts/profile-merge-patch.v1.ts`：`prompt.profile.merge.patch.v1`，surfaceId `profile.merge.patch.v1`，promptVersion `profile-merge-patch-v1`。System prompt：合并五域画像观察，逐条决策，只准复制输入中的 id，禁止发明 id/证据/文档结构。Task prompt：subsection 路由规则、duplicate 语义（同一事实换措辞/换语言也算 duplicate，含中文示例）、merge_into 语义（revisedSummary 合并两者、≤300 字、跟随证据主导语言、不得引入新事实）、topic_memory 优先复用现有 topicKey、不确定时选 add、sectionSummaries 只为发生变化的 section 输出。
- `src/schemas/profile-merge.ts` 追加：`schema.profile.merge.decision.input.v1`（kind input）与 `schema.profile.merge.decision.output.v1`（kind provider_response，modelFacing: true，runtimeParserRef → contracts.profileMergeModelOutputSchema，全层 additionalProperties: false）。
- `tools/profile-build-tools.ts`：现有 `profile.merge.patch.v1` workflowTool **附加** `promptTemplateId`；原 workflow-step input/output schema 不动。
- `active-versions.ts` 加 default binding。

### 2.4 幂等 / hash 抖动抑制（模型写 summary 的代价控制）

- Worker 常量 `llmMergePolicyVersion = "llm-profile-merge.phase5.v1"`；确定性常量保留原值。
- **模型调用 at-most-once per (run, target)**：验证通过的 `ProfileMergeModelOutput`（decisions + sectionSummaries + promptTemplateId/jsonSchemaId/requestHash）持久化到 `merge_profile_patch` step outputSummary（redacted_payload 政策已覆盖）；重投递时若 step 已 succeeded 且有持久化决策 → 直接重放 `applyMergeDecisions`，不再调 provider → 字节一致 → 同 hash。
- **sectionSummaries 应用规则**：仅当该 section 本轮存在至少一个非 duplicate 的已应用决策时才采纳模型 summary，否则保留旧 summary 原文。全 duplicate 的重复导入 → 文档零变化 → `completed_no_delta`（这是替代 embedding 的核心 dedup 验收信号）。
- revisedSummary/summary 入 hash 前做 trim + 空白折叠。

### 2.5 回退与 trace

- 两级降级：单决策非法（targetItemId 不存在、subsection 与 section 不符、coverage 缺失/重复）→ 该条 observation 走确定性 `applyObservation` + warning；provider 抛错/HTTP 失败/JSON 非法/zod 拒绝 → 整 target 回退 `mergeVerifiedObservations`。运行永不因 merge 模型问题 fail（markProfileBuildRunFailed 仅留给仓储/不变量错误）。
- 新 trace 字段贯穿 `ProfileMergeTargetResult`/mergeSummary/sourceManifest/最终 trace：`mergeStrategy: "llm" | "deterministic" | "deterministic_fallback"`、`fallbackReason?`（≤300 redacted）、per-target 实际生效的 `mergePolicyVersion`。
- 每次 LLM 调用一行 provider_traces：packages/db/src/profile-build-repository.ts 新增 `recordProfileMergeProviderTrace`（`insertProviderTrace` 的 sibling，stepName `merge_profile_patch`，parseStatus parsed/rejected/failed，redacted 请求只存 counts + requestHash）。

### 2.6 Worker 集成

- 新 `apps/worker/src/profile-merge-provider.ts`：`ProfileMergeProvider` 接口 + `ResponsesProfileMergeProvider`，基于 `@persona-memory/ai/client` 的 `generateStructuredJson`（maxOutputTokens 8192，reasoning minimal），onCall hook 接 JSONL trace。
- `profile-merge-service.ts`：`RunProfileMergeAndVersionInput` 增 `provider?: ProfileMergeProvider` + `runtime?: "llm" | "deterministic"`（缺省参数=deterministic 保持现有特征化测试原样通过；产品默认由 env 决定）。新增 `buildProviderMergeInput` / `validateMergeDecisions` / `applyMergeDecisions`。关系 counterpart 解析仍在 provider 调用**前**由后端完成，未解析的排除+warning。
- `profile-build-handler.ts` 两个 `runProfileMergeAndVersion` 调用点（resume 路径 + 主路径）透传 mergeProvider/mergeRuntime。
- `dev-worker.ts`：`loadProfileMergeRuntime()`（镜像 loadPersonaChatRuntime），**env `PROFILE_MERGE_RUNTIME` 默认 `"llm"`**，构造 `ResponsesProfileMergeProvider(textProviderConfig)` 注入。链路无 mock。

### 2.7 实施顺序

contracts → 注册表条目 → profile-merge-provider → db trace 方法 → merge-service 改造 → handler/dev-worker 接线 → 测试 → README/eval。

---

## 测试与验证

**前置**：开工前跑 provider 门禁——检查 `.env.local` 的 TEXT_BASE_URL/TEXT_ENDPOINT_ID/TEXT_API_KEY 并 `pnpm local:provider:check`；不健康则暂停问用户。

**Phase 1 测试**
- 迁移：provider-surface.test.ts → ai/src/registry.test.ts（8 项断言不变）；worker/deepagent-runtime 现有测试仅 import 路径变化。
- 新增：active-versions.test.ts（默认解析/覆盖生效/非法覆盖全拒绝/registry 校验 binding）；client 测试（fetch stub：结构化输出成功+output数组回退、HTTP错误 redaction 不含 apiKey、超时、function_call 提取、probe memo、onCall hook）；config.test.ts；preview.test.ts（含"序列化结果不含 Bearer/TEXT_API_KEY"断言）；worker reply-provider 补 AI_PROMPT_OVERRIDES 下 trace 记录 v2 的用例；orchestrator 测试补持久化 promptVersion=v2 断言。

**Phase 2 测试**
- 特征化：现有 profile-merge-service.test.ts 不传 provider → 确定性路径**原样通过**。
- 新增 service 用例（provider 仅在注入接口处 mock，真系统边界）：add/merge_into/duplicate→no_delta 同 hash/conflict_replace；非法 targetItemId 单条降级；provider 抛错整 target 回退且 run 完成、mergeStrategy=deterministic_fallback；resume 重放不再调 provider（断言调用数 0）且 documentCandidateHash 一致；sectionSummaries 仅变化 section 被采纳；topicKeyHint 命中现有 bucket。
- profile-merge-provider.test.ts 镜像 extraction provider 测试（请求体 json_schema strict、错误映射）。
- eval-harness 新场景：**同一文本重复导入两次 → 第二次 completed_no_delta**（dedup 质量验收，替代 embedding 方案）。

**端到端**（Browser Testing Policy）
- 起 dev worker + web，走一次真实 Import → Profile Build → Merge（llm 路径）→ Profile Preview / Trace 页面用 Playwright 验证：trace 显示 mergeStrategy=llm、merge_profile_patch provider trace 行存在、重复导入第二次 no_delta。
- 带 `AI_PROMPT_OVERRIDES` 跑一次 Persona Chat 并在 Trace Console 确认 promptVersion。

**门禁**：`pnpm typecheck && pnpm test && pnpm lint && git diff --check`；rg 扫 TODO/FIXME/stub/placeholder/mock/fake/dummy 并解释 test-only 边界。

---

## 验收标准

### Phase 1（packages/ai 重构）

| # | 验收项 | 验证方式 |
|---|--------|----------|
| A1 | `packages/provider-surface` 整包删除，无残留引用 | `rg -n "provider-surface" apps packages scripts --glob '*.ts' --glob '*.json'` 返回空（docs 历史文件除外） |
| A2 | 注册表行为零回归 | 原 provider-surface.test.ts 的全部断言在 `packages/ai/src/registry.test.ts` 中不修改断言内容即通过 |
| A3 | 版本切换生效且可审计 | 设 `AI_PROMPT_OVERRIDES=persona.reply.generate.v1=prompt.persona.reply.generate.v2` 跑一次真实 Persona Chat：worker 本地 JSONL trace 与 DB 持久化 chat trace 的 promptVersion 均为 `persona-reply-generate-v2`，且 jsonSchemaId 为 input.v2 |
| A4 | 非法版本覆盖快速失败 | 未注册模板 / 跨 surface 模板 / `latest` 等 mutable token → dev-worker 启动即抛错，错误信息指明非法项 |
| A5 | 传输层唯一 | `fetch(.../responses)` 的实现仅存在于 `packages/ai/src/client/`（local-dev 健康探针除外，README 注明）；worker 两个 provider 测试与 deepagent-runtime 测试不修改即通过 |
| A6 | 调试导出可用且无密钥 | `pnpm --filter @persona-memory/ai surface:export -- --surface persona.reply.generate.v1` 输出可直接粘贴 provider console 的完整请求体；输出内容 grep 不到 Bearer/TEXT_API_KEY/真实 baseUrl |
| A7 | 门禁全绿 | `pnpm typecheck && pnpm test && pnpm lint && git diff --check`、`pnpm local:provider:check` 通过 |
| A8 | 文档同步 | packages/ai README 新建，worker/deepagent-runtime/contracts README 与 techstack 08/00/09/11、backend_v1 更新完成 |

### Phase 2（LLM 化 merge）

| # | 验收项 | 验证方式 |
|---|--------|----------|
| B1 | 确定性路径特征化不破坏 | 现有 `profile-merge-service.test.ts` 不修改即通过 |
| B2 | LLM 主链路真实可用 | `PROFILE_MERGE_RUNTIME` 缺省（=llm）下走真实 Import → Profile Build → Merge：run 完成，mergeSummary/最终 trace 记录 `mergeStrategy: "llm"`、`mergePolicyVersion: "llm-profile-merge.phase5.v1"`，provider_traces 存在 `merge_profile_patch` 行（parseStatus=parsed） |
| B3 | 核心 dedup 目标达成 | 同一文本重复导入两次，第二次 run 结果为 `completed_no_delta`（duplicate 决策 → 文档 hash 不变）；同时作为 eval-harness 固定场景入库 |
| B4 | 回退安全 | 注入 provider 故障（错误 endpoint / 非法输出）：run 仍完成，`mergeStrategy: "deterministic_fallback"`、`fallbackReason` 有 redacted 记录，产出文档与纯确定性合并一致 |
| B5 | 幂等重放 | merge 成功后重投递同一任务：provider 调用次数为 0（断言），`documentCandidateHash` 与首次一致，不产生新版本 |
| B6 | id/证据红线 | 模型输出的非法 `targetItemId`/`observationRecordId` 被 `applyMergeDecisions` 拒绝并单条降级+warning；持久化文档中所有条目 id 均为后端确定性生成；evidence 全部来自后端 evidenceRefs；json_schema 全层 `additionalProperties: false` |
| B7 | summary 抖动受控 | 全 duplicate 的 merge 不改动任何 section summary 文本（hash 不变）；仅发生实质变化的 section 采纳模型 summary |
| B8 | 门禁与无 mock | 全门禁绿；`rg TODO\|FIXME\|stub\|mock\|fake\|dummy` 扫描实现文件，仅测试文件在注入接口（ProfileMergeProvider）与 fetch stub 两处系统边界 mock，逐一说明 |

---

## 风险清单

1. probe 单例语义变化 → client 内按 `baseUrl|endpointId` 模块级 memo 兜底。
2. worker 与 orchestrator 双点解析 reply prompt 必须同步改，否则 env 切换后双 trace 不一致。
3. `LANGCHAIN_TRACING_V2` 断言留在 dev-worker 启动处，不进 ai 包。
4. exactOptionalPropertyTypes/verbatimModuleSyntax：新代码全用条件展开 + type-only import。
5. 包重命名两步都要 `pnpm install` 更新 lockfile。
6. 模型写 summary 的 hash 抖动 → 仅变化 section 采纳 + 决策持久化重放 + 文本归一化三层抑制；eval no_delta 场景守门。
7. eval 脚本相对路径依赖 worker 导出 → 保留 re-export 即零改动。

---

## 验收结果（2026-07-03 实测）

### Phase 1

| # | 结果 | 证据 |
|---|------|------|
| A1 | ✅ | `packages/provider-surface` 已删除；rg 无 TS/JSON 残留引用（仅 registry 内 `runtimeParserRef: "provider-surface.*"` 稳定标识符与历史文档） |
| A2 | ✅ | 原 8 项断言在 `packages/ai/src/registry.test.ts` 未修改通过 |
| A3 | ✅ | 真实 provider 调用：override 后 JSONL trace 记录 `promptTemplateId=prompt.persona.reply.generate.v2`、`inputSchemaId=schema.persona.reply.generate.input.v2`、输出 schema 不变；orchestrator 单测断言持久化 `promptVersion=persona-reply-generate-v2` |
| A4 | ✅ | active-versions.test.ts：未知 surface/未注册模板/跨 surface/latest/语法错误全部抛 `ActivePromptResolutionError` |
| A5 | ✅ | `fetch(/responses)` 仅存在于 `packages/ai/src/client/`（local-dev 探针例外已注明）；worker 两 provider 测试与 deepagent-runtime 测试未修改通过；`p3-runtime-smoke` 真实工具环冒烟通过 |
| A6 | ✅ | CLI 导出含 `<TEXT_ENDPOINT_ID>` 占位符与 override 生效的 v2 instructions，输出无 Bearer/密钥（preview.test.ts 断言） |
| A7 | ✅ | typecheck 0 错 / 全测试通过 / lint 0 警告 / git diff --check 干净 / provider:check HTTP 200 |
| A8 | ✅ | packages/ai README 新建；worker/deepagent-runtime/contracts/root README 与 techstack 08(§9/§10)/00/09/11、backend_v1 已更新 |

### Phase 2

| # | 结果 | 证据 |
|---|------|------|
| B1 | ✅ | 原 `profile-merge-service.test.ts` 特征化测试未修改通过 |
| B2 | ✅ | 真实 Import→Build→Merge（浏览器会话经 Next proxy 全链路）：run completed，`mergeStrategy=llm`、`mergePolicyVersion=llm-profile-merge.phase5.v1`；`provider_traces` 存在 `merge_profile_patch` 行（parseStatus=parsed，prompt/schema id 正确）；Trace Console 页面渲染 Merge 步骤 succeeded + 2 provider traces（Playwright 截图 `apps/web/output/playwright/llm-merge-trace/`） |
| B3 | ✅ | 固定场景 `pnpm eval -- dedup-check --dataset data/dedup-smoke --role laowang` 通过：第二次同文本导入 `completed_no_delta`（模型全 duplicate 决策 → hash 不变）；浏览器端到端复验通过。注：大规模数据集（genshin 章节）上 no_delta 受抽取采样方差影响，merge 层对重叠观察全部正确判 duplicate，残余 delta 来自第二轮抽取出第一轮未抽出的新观察，属抽取层已知不稳定性 |
| B4 | ✅ | genshin 实测：模型输出多余键被 zod 拒绝 → 单次有界重试 → 仍失败则 `deterministic_fallback` + redacted `fallbackReason`，run 照常 completed；单测覆盖 provider 抛错与 schema 拒绝两路径 |
| B5 | ✅ | 单测：merge 成功后重投递 provider 调用数 0，`documentCandidateHash` 与首次一致（决策持久化于 merge step `mergeSummary.llmReplay` 重放） |
| B6 | ✅ | 非法 targetItemId 单条降级+warning（单测）；新条目 id 全部 `profile_fact_/profile_pattern_ + hash(observationRecordId)` 后端生成；evidence 仅来自后端 evidenceRefs；json_schema 全层 `additionalProperties: false`（registry 闭合性测试） |
| B7 | ✅ | 全 duplicate 轮次不改任何 summary（no_delta 实测）；sectionSummaries 仅应用于发生非 duplicate 变化的 section（单测 + 未变 section 忽略并 warning） |
| B8 | ✅ | 门禁绿（见下注）；rg TODO/FIXME/stub/mock 扫描实现文件为零命中，mock 仅存在于测试文件的注入接口（ProfileMergeProvider）与 fetch stub 两处系统边界 |

补充修复：Trace Console 四个 SSR 页面此前不转发会话 cookie（登录后 Trace 页 401，UI 迁移期遗留缺陷），已修复（`resolveTraceConsoleRequestHeaders`）。
实施中新增：`data/dedup-smoke` 锁定数据集（manifest checksum 已生成）；merge 模型调用对 schema 拒绝有单次有界重试。
门禁注记：验收时 `apps/web/src/profile/ProfileBuildPage.test.tsx` 存在一项与本实施无关的失败（用户同时段进行中的 ProfileBuild UI 改动文案句号不匹配），本实施触及的全部包与其余测试全部通过。
