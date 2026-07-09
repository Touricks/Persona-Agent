# B1 验收报告 — 决策校准 + Build 侧 Spike + ADR-012~015

Date: 2026-07-04
Phase: B1（p3-profile-extraction-roadmap.md §2，硬门阶段）
Result: **通过**（成本硬门通过、整包 vs 分页已裁决、四份 ADR 落档、Architecture 05/06 已修订）；未满足项与口径变更显式列于文末。

---

## 1. 交付物清单

| 交付物 | 路径 |
|---|---|
| Spike 脚本（6 个，非生产） | `scripts/spikes/profile-build-agentic/`：spike-shared.ts / spike-a-cache.ts / spike-a2-cache-structure.ts / spike-b-longinput.ts / spike-c-concurrency.ts / spike-d-pointer-uniqueness.ts |
| Spike 夹具（gitignored，含原文不入库） | `runtime/dev-state/spike-fixtures/spike-input.json`（1567 消息/3 源，取自正文完整的 failed run `profile_build_run_0e98a818…`）、`spike-d-evidence.json`（1390 条已验证引文 + filename 对齐的 5242 条完整消息 universe） |
| ADR-012 抽取 agentic runtime + 整包裁决 + 缓存布局约束 | `docs/persona_memory_v10/adr/ADR-012-profile-build-agentic-extraction-runtime.md` |
| ADR-013 dry-run verify 工具 + 指针修复 + 修正指引分类 | `docs/persona_memory_v10/adr/ADR-013-dryrun-verify-tool-in-extraction-loop.md` |
| ADR-014 merge 不 agent 化 + 记忆节奏四档位 | `docs/persona_memory_v10/adr/ADR-014-merge-structured-with-memory-rhythm-tiers.md` |
| ADR-015 数值指标决策 + 中文频率词补丁 | `docs/persona_memory_v10/adr/ADR-015-no-model-authored-numeric-persona-dimensions.md` |
| Architecture 05 修订（§3 状态/§4 step/§5 contract/§13 gates） | `docs/persona_memory_v10/architecture/techstack/05-profile-build-workflow.md` |
| Architecture 06 修订（§7 retention×sectionStatus 联动） | `docs/persona_memory_v10/architecture/techstack/06-versioning-retention-restore.md` |

## 2. 验收标准逐条

### 2.1 Provider preflight（External Provider Gate）

- 标准：TEXT_* 就绪且端点健康 → 命令：`npx -y pnpm@9.15.4 local:provider:check`
- 输出摘录：`provider_http=200 / provider_status=completed / provider_response_id=present`

### 2.2 Spike A + A2 — 缓存经济性（成本硬门）与缓存键结构

- 命令：`npx -y pnpm@9.15.4 exec tsx scripts/spikes/profile-build-agentic/spike-a-cache.ts`（两轮）与 `spike-a2-cache-structure.ts`
- 证据（真实 provider doubao-seed-2-1-pro-260628，payload = 1567 消息 / 139,821 chars = **68,522 input tokens**）：
  - 首轮相同两调用（间隔 5s）：`cached_tokens: 0 / 0`（resp_02178315339311…、resp_021783153398221…）
  - 约 5 分钟后同调用两次：`cached_tokens: 68522 / 68522`（100% 命中，延迟 5212ms→1481ms，resp_021783153445439…）
  - A2 探针：完全相同 → 100% 命中；**instructions 变体 → 0**；改最后一条消息 → 67,384/68,503（98.4%）；改第一条消息 → 0
  - 显式 `caching:{type:"enabled"}` → HTTP 400 `caching is not supported for instructions`
- 判定：**硬门通过**。隐式严格前缀缓存存在（条目异步构建，5s 未就绪 / ~5min 就绪）；E2 基线 cachedInputTokens=0 系每次 eval 新 workspace 前缀不同所致。**通过条件 = ADR-012 第 3 条布局约束**（instructions 五域一致、共享 payload 在前、per-section 指引缀后），此布局下五路调用 input 乘数 ≈1.8×（非 15–30×）。

### 2.3 Spike B — 长输入形态（整包 vs 分页裁决）

- 命令：`npx -y pnpm@9.15.4 exec tsx scripts/spikes/profile-build-agentic/spike-b-longinput.ts`
- 输出摘录：`messages=1567 payloadChars=139821 inputTokens=68522 tokensPerPayloadChar=0.4901`；`fits 131072 token context: measured=true`；`fits 262144: measured=true`
- 判定：观测最大 build scope（1567 消息，> E1 的 1450 参考）仅 68.5k tokens，128k/256k 上下文均富余 → **裁决整包注入**（ADR-012）；分页读蓝图保留为 >~100k tokens 极端源的逃生门。全数据集外推（745k tokens）超上下文，但单次 build 从不整包摄入全数据集，不构成反例。

### 2.4 Spike C — 并发限流

- 命令：`npx -y pnpm@9.15.4 exec tsx scripts/spikes/profile-build-agentic/spike-c-concurrency.ts`
- 输出摘录：wave1（5 并发 tiny）全部 `http=200`，819–1339ms；wave2（3 并发全量 68.5k payload）全部 `http=200`，1908–2384ms；无 429、无 rate-limit 响应头
- 判定：预设"role_profile 先行 + 四域并发 2"有充分裕量；瞬时 5 并发无限流（sustained 负载未测，列未验证项）。

### 2.5 Spike D — 指针修复回收上界（不调模型）

- 命令：`npx -y pnpm@9.15.4 exec tsx scripts/spikes/profile-build-agentic/spike-d-pointer-uniqueness.ts`
- 输出摘录（1,249 条真实已验证引文，按 quote 长度分桶）：

  | 桶 | n | 唯一精确命中 | 唯一命中且消息正确 | 多重命中 | 零命中 |
  |---|---|---|---|---|---|
  | ≤8 | 30 | 90.0% | 90.0% | 10.0% | 0 |
  | 9–16 | 97 | 100% | 100% | 0 | 0 |
  | 17–32 | 490 | 98.4% | 98.4% | 1.6% | 0 |
  | ≥33 | 632 | 100% | 100% | 0 | 0 |
  | **合计** | **1,249** | **99.1%** | **99.1%** | 0.9% | 0 |

  normalized-only 命中 = 0（exact-only 修复零损失）；skipped（scope 不完整）= 141。
- 判定：指针修复回收天花板 ≈99%，红队"短引文修复率趋 0"的担忧在真实数据上不成立（90% 引文 ≥17 字符）。B3 验收预期值以此表为准。
- **口径变更（相对 p3 原文）**：原计划"对 E2 被拒候选重放"不可行——两个数据事实：(a) 被拒 `observation_records` 不持久化 evidencePointers（`evidence_ref_ids=[]`）；(b) completed run 的 canonical 消息正文被 retention 置换为 `[discarded after successful merge]`。改用"已验证引文 × filename 对齐完整 scope"的唯一性上界口径（严格且样本量大 18 倍）。该观测缺口已写入 ADR-013，并新增 B3 工作项：为 rejected 行补脱敏指针元数据。

### 2.6 静态门

- `rg -n "spikes/profile-build-agentic" apps/ packages/ --glob '!*.md'` → 零命中（exit 1）✓
- `rg -n "deepagents" packages/ apps/ --glob '!*test*' --glob '!*.md'` → 零命中（exit 1）✓（ADR-011 门禁扩展覆盖）

### 2.7 强制暴露

- 四份 ADR 均含「未验证项」小节 ✓（缓存构建延迟精确窗口 / sustained 限流 / 缓存计费比例 / 回抄失真引文保真率 / 修订上限数值 / 强度标签阈值）。

## 3. 对后续阶段的输入

1. **B3/B4/B5 硬约束**：per-section prompt 布局必须共享 token 前缀（ADR-012 §3）；`profileSectionGuidance` 注入位置 = user input 末尾。
2. **B3 新增工作项**：rejected observation_records 补脱敏指针元数据（messageId + quote 长度/哈希）。
3. **B4 排序确认**：role_profile 先行（30–90s 生成窗口）+ 四域并发 2 与缓存异步构建窗口对齐。
4. Spike D 分桶表 = B3 指针修复单测与集成回放的预期值基准。

## 4. 未满足项

- 无阻塞项。Spike D 的"E2 被拒候选直接重放"因数据不可得改为上界口径（见 2.5，已在 p3 §2 的原始意图范围内给出等价证据）。

## 5. 回归尾栏

本阶段零生产源码变更（spike 脚本 + 文档 + ADR）。

- `npx -y pnpm@9.15.4 typecheck` → exit 0，全仓 0 错误（root tsconfig include 含 `scripts/spikes/**/*.ts`，spike 文件在项目配置下通过严格检查）；
- 静态门见 §2.6（spike 目录零生产 import、deepagents 零命中）；
- `pnpm test`/`pnpm lint`/`git diff --check` 与 B2 生产代码变更做联合回归（见 B2 验收报告回归尾栏）。
