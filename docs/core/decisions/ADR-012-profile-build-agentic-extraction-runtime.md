# ADR-012: ProfileBuild 抽取采用与 Chat 同构的 LangChain Agentic Runtime（整包注入形态）

Status: accepted 2026-07-04

## Decision

1. ProfileBuild 抽取阶段的 agentic runtime 采用与 Persona Chat 同构的 LangChain 组件：
   自研 `ArkResponsesChatModel` 适配（沿 ADR-009）+ 手写有界工具循环（沿 ADR-011 对
   `deepagents` npm 包的否决与静态门禁，`rg "deepagents"` 生产路径零命中门扩展覆盖
   `packages/deepagent-runtime/src/profile-build/`）。
2. **长输入形态裁决：整包注入**。per-section 循环把全量 canonical 消息 payload 直接注入
   user input，循环工具最小集为 `verify_section_candidates_dryrun` + `emit_profile_section_signals`；
   `read_source_messages` 分页读工具**不进入 P0 allowlist**（设计蓝图保留，见逃生门）。
3. **缓存前缀布局约束（成本硬门的通过条件）**：五个 per-section 调用必须共享相同 token 前缀——
   instructions 五域完全一致；共享消息 payload 在 user input 前部；per-section 指引文本
   **追加在 user input 末尾**。禁止把 per-section 指引放进 instructions 或 payload 之前。
4. 落包归属：`packages/deepagent-runtime/src/profile-build/` 平行实现；deepagent-runtime
   不依赖 `@persona-memory/db`，dry-run verifier 与消息集由 worker 注入（同
   `PersonaChatProfileReadToolReader` 模式）；仅共享 `langchain/model.ts` 与抽出的纯函数。

## Evidence（scripts/spikes/profile-build-agentic/，2026-07-04，真实 provider doubao-seed-2-1-pro-260628）

- **Spike A（缓存硬门）**：1567 消息 / 3 源 / payload 139,821 chars = **68,522 input tokens**。
  首轮两次相同调用 `cached_tokens: 0/0`（间隔 5s，responseId resp_02178315339311…/…398221…）；
  约 5 分钟后重跑同一调用对 `cached_tokens: 68522/68522`（100% 命中，延迟 5212ms→1481ms，
  resp_021783153445439…）。结论：Ark 隐式前缀缓存真实存在，条目**异步构建**（5s 未就绪、
  ~5min 就绪）；E2 基线 cachedInputTokens=0 是因每次 eval 新建 workspace 导致前缀不同。
- **Spike A2（缓存键结构）**：完全相同 → 100% 命中；**instructions 变体 → 0 命中**；
  改最后一条消息 → 67,384/68,503（98.4%）命中；改第一条消息 → 0 命中。
  结论：严格 token 前缀键、instructions 参与前缀 → 决定第 3 条布局约束。
- **Spike A（显式缓存开关）**：`caching: {type:"enabled"}` 与 `instructions` 字段不兼容
  （HTTP 400 InvalidParameter），生产路径依赖隐式缓存。
- **Spike B（长输入）**：68,522 tokens 对 128k/256k 上下文均富余；观测最大 build scope
  （1567 消息，超过 E1 的 1450 参考规模）无需分页。tokensPerPayloadChar≈0.49。
- **Spike C（并发）**：5 路并发 tiny 调用 + 3 路并发全量 payload 调用全部 HTTP 200、
  无 429、无 rate-limit 响应头（全量调用延迟 1.9–2.4s，缓存命中态）。
- **成本核算**：共享前缀布局下五 section 调用 input 成本 ≈ 1×未缓存 + 4×缓存价，
  乘数约 1.8×（对比曾担心的 15–30×）。成本硬门**通过**。

## Rationale

整包注入以最低复杂度获得与 fixed 通道一致的输入基准（同一 payload/缓存前缀、dry-run 与
权威 verify 基准一致），且消除分页读的覆盖回归风险（agent 可能不读完全部页）。缓存布局
约束把五路 fan-out 的经济性从"不可行"翻转为 1.8× 乘数。

## Consequences

- B4/B5 的 per-section prompt 组装必须遵守第 3 条前缀布局（B4 fixed 通道同样受益）。
- role_profile 先行 fail-fast 的排序与缓存异步构建窗口天然对齐：首调用（role_profile）
  完成时缓存大概率已就绪，四个跟随域并发调用命中。
- `read_source_messages` 分页蓝图保留为逃生门：build scope 估算超过 ~100k tokens 时按源
  大小自适应切换（≤N 整包 / >N 分页），启用前需补 ADR 附录。
- 静态门：`rg -n "spikes/profile-build-agentic" apps/ packages/ --glob '!*.md'` 零命中。

## 未验证项

- 缓存条目构建延迟的精确窗口（观测区间 5s–5min，未二分）；四域并发在缓存未就绪时的
  全额计费退化幅度（最坏 5× 单次，重试/后续 build 回落 1.8×）。
- 生产级持续负载下的限流阈值（Spike C 为单租户瞬时并发，无 sustained 压测）。
- 缓存折扣的精确计费比例（以火山引擎账单口径为准，spike 仅证明 cached_tokens 上报）。
