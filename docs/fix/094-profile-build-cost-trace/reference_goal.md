# GOAL：修复 profile-build merge incomplete 截断失效 + run 终态提前翻转（092）

> 本文件是自包含 /goal 提示词，供 worktree 实施会话使用。规划/验收会话为原分析会话，实施完成后回其裁决。
> 实施会话开工第一步：`git rev-parse --show-toplevel` 确认自己在独立 worktree（不是主检出）；后续给 executor/reviewer 的每份派单 prompt 第一行必须写明该命令输出的绝对路径，并要求 subagent 开工自检（subagent 不继承 worktree 工作目录）。

## 背景（自包含）

端到端实测（workspace 071023Test，run `profile_build_run_9ab1cd40-a640-432b-aef7-ed62a7904726`，双 target role）：提交 a9249b87（091/087 D4 提档）把 merge 的 reasoning effort minimal→medium（apps/worker/src/profile-merge-provider.ts:62），但 `defaultMergeMaxOutputTokens = 8192`（同文件 :10）未同步提高——同一提交在抽取侧已因"reasoning tokens 计入 max_output_tokens"（B4 校准）把 sectionBudgets 提到 16384。doubao-seed-2-1-pro 的 medium 档单次产生 6.2k–10.6k reasoning tokens，merge 输入更大（全量渲染 sections + 18 obs），每次调用 reasoning 烧满 8192 上限、尚未输出 JSON 即被截断，provider 返回 status='incomplete'，ark client 抛 "Provider response status was 'incomplete'."（packages/ai/src/client/ark-responses-client.ts:233 附近）。merge 服务的第二次尝试是字节相同请求重放（apps/worker/src/profile-merge-service.ts:343），确定性同败 → deterministic_fallback。双 target 4 次调用全败、各约 4 分钟，LLM merge 静默失效。

并发缺陷：`savePersonaVersion`（packages/db/src/profile-build-repository.ts:1362，终态写入 :1403 附近）在每 target 循环内把 run 终态写成 completed；target① 保存后 run 即显示完成，target② 的约 8 分钟在"已完成"表象下继续跑（观测失真；worker 中途崩溃时 target② 会在 completed 状态下被静默丢失）。

完整根因与验收标准见同目录 README.md。P2（档位/并发复审）不在本 GOAL 范围。

## 切片（逐条派 executor，S1 与 S2/S3 文件域有重叠，按序执行勿并发）

### S1（P0-1 + P0-2：预算 + 截断止损；apps/worker + packages/ai）
1. `apps/worker/src/profile-merge-provider.ts:10`：`defaultMergeMaxOutputTokens` 8192→16384，注释对齐 087/091 D4（reasoning tokens 计入 max_output_tokens）。
2. `packages/ai/src/client/ark-responses-client.ts` 抛错处：`ArkResponsesClientError` 携带机器可判别的 providerStatus/truncated 标记（复用既有 details 结构则复用）；`ProfileMergeProviderError` 透传该标记，禁止下游字符串匹配 message。
3. `apps/worker/src/profile-merge-service.ts:343` attempt 循环：截断类失败的第二次尝试把 `maxOutputTokens` 提升 ×2（命名常量；`ProfileMergeProviderRequest.maxOutputTokens` 已存在，从 service 按尝试传入）；非截断错误保持现有重试语义；两败仍落现有 deterministic fallback，fallbackReason 格式不变；不得破坏 `replayPersistedMergeDecisions`（:326-329）"每 run target 最多真调一次模型"的重投递幂等。

### S2（P1：run 终态时序；packages/db + apps/worker）
终态写入从 `savePersonaVersion` / duplicate-hash 路径剥离（或加 finalize 开关），`runProfileMergeAndVersion`（profile-merge-service.ts:110 起）target 循环结束后一次性写聚合终态：任一真实 commit → `completed`；全部 no-delta → `completed_no_delta`；failed / completed_partial 判定语义不动。保持"终态 → retention（`assertRunCompletedForRetention`）→ write_trace"顺序；`assertRunNotTerminal` 与崩溃重投递（existingSaveStep 幂等恢复）路径仍须成立，相关单测同步更新。

### S3（测试与门禁收口）
- 单测覆盖：截断标记透传、截断后第二次尝试提升 maxOutputTokens 且非同参、双 target 首个 save 后 run 仍 running、聚合终态规则、重投递幂等。只 mock 外部 provider fetch 边界，禁止 mock 内部模块/仓库。
- `pnpm typecheck`、`pnpm test`、`pnpm lint`、`git diff --check` 全绿；`rg -n "TODO|FIXME|stub|placeholder"` 自查改动文件。
- 受影响模块 README 同步：apps/worker、packages/ai、packages/db。
- 不 commit 不 push 由编排会话统一处理（或按实施会话惯例在 worktree 分支提交，勿动 main）。

## 验收（reviewer 独立复核 + 编排会话最终裁决）

1. reviewer 只读复核 + 亲自重跑四门禁；
2. 端到端：新建双 target 工作区（复用 fixtures/input_example 导入流程）触发构建，查 `provider_traces`：`prompt.profile.merge.patch.v3` 应 `parsed`、result_summary `mergeStrategy: "llm"`；构建期间轮询 run.status，确认首个 target 保存后 run 仍为 running，终态翻转时刻 ≈ worker_runs.finished_at；
3. provider gate：实施前验证 `.env.local` 的 TEXT_BASE_URL/TEXT_ENDPOINT_ID/TEXT_API_KEY 可用，缺失即暂停求助，禁止 mock 顶替。

## 收尾

/docs-finalize 归类 092 draft（撞号让号）→ merge 回当前开发分支 → 删 worktree；报告回验收会话。
