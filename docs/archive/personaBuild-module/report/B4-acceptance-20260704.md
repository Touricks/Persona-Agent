# B4 验收报告 — fixed per-section 通道成为真实 build 路径 + 基线报告

Date: 2026-07-04
Phase: B4（p3-profile-extraction-roadmap.md §5）
Result: **通过**。per-section 结构化单调用通道已取代五域单调用成为默认 build 路径；量化收益全部兑现且大幅超标——全损率 40%→**0%**、chatReadiness 40%→**100%**、验证拒绝率 38.5%→**9.8%**、缓存命中 0→**62.8%**；`extraction-fixed-baseline` 报告已产出（B5 归因基线 + 95% recall gate 阈值就绪）。一处执行中发现的预算失配（relationship_memory 超 8192 上限）已校准并让 completed_partial 路径在真 provider 下意外获得端到端验证。多 agent 对抗审查确认 10 项发现：5 项 B4 新代码问题当场修复，5 项既有行为窗口问题记录于 §6。

---

## 1. 交付物清单

### 核心（主会话）
- **`apps/worker/src/profile-section-extraction-service.ts`（新，两 runtime 共用骨架）**：`prepareProfileExtractionInput` 一次 → `ensureSectionExtractionSteps` → role_profile 先行 fail-fast（失败短路省四域费用）→ 其余四域并发 2（`PROFILE_BUILD_SECTION_CONCURRENCY` 可调）→ 每域：已 succeeded 跳过（零 provider 调用）→ fixed 单调用（预算/effort 从 `deepagent.profile_extraction_agent.v1` 读取，单一配置源）+ 域级一次有界重试 → section echo 校验后剥离 + 严格契约解析（含 provider-合法噪声确定性归一化）→ `noEvidenceReason`/model warnings 双双过 `redactNoEvidenceReason` 红线扫描 → `recordProfileSectionExtractionResult`（section 化 trace/step/toolcall）→ **成功域立即权威 verify**。终态后 `markSectionExtractionRollupCompleted` + `markVerifyCandidateSignalsSucceeded` 收拢聚合步骤。
- **缓存前缀布局（ADR-012 §3 落实）**：instructions 五域字节一致；providerInput 以 `messages` 块**领头**、run 域 id 靠后、`sectionGuidance` 恒为末键——run 内五调用与跨 run 同源 build 共享最长隐式缓存前缀（旧布局 `profileBuildRunId` 领头是 E2 cachedInput=0 的直接原因）。
- **`profile-build-handler.ts` 重写**：sectionStatuses 贯穿 merge（resume 路径经 `getProfileBuildSectionStatusMap` 从耐久行重建）；retentionAllowed = 无 failed_* 域。
- **`profile-merge-service.ts`**：`sectionStatuses`/`retentionAllowed` 输入；retention 不允许时 `markRetentionCleanupSkipped`（步骤 skipped，reason=failed_sections_present）；finalize 传 sectionStatuses 触发 B3 决策表升级。
- **`dev-worker.ts`**：`loadProfileBuildRuntime()`（默认 **fixed**；langchain 启动即 fail-fast 至 B5）；`PROFILE_BUILD_SECTION_CONCURRENCY` 装载；handler 注入 BullMQ attemptContext（`attemptsMade`/`maxAttempts`）实现末次尝试 partial 聚合。
- **`errors.ts`**：`profileBuildSectionFailureAudit` 审计表（2 失败类 × core × 末次维度全覆盖）+ `resolveSectionFailureAction`；核心域失败恒 abort，非核心域非末次 retryable、末次 record_continue_partial（E2 教训：validation 失败非末次保持可重试）。
- **旧件退役**：`profile-extraction-service.ts`（含 32768 共享预算 038 权宜参数）删除；`reasoningEffort` 硬编码 "minimal" 改为 config 驱动（provider 请求新增 `reasoningEffort` 透传）。
- **合同修正（B3 缺陷）**：`profileSectionExtractionEmitSchema.signals` 由观察级修正为信号级 `[{targetRoleHint, observations[]}]`（权威 verify 必需 per-signal `targetRoleHint` 才能归属目标角色；与已注册模型面 JSON schema 对齐）；dryrun 候选同步加 `targetRoleHint`；section 仍循环钉住（契约拒绝模型自报 section，echo 校验后剥离）。
- **预算校准（真实数据驱动）**：relationship_memory `maxOutputTokens` 8192→16384（基线首 run 实测该域超限 → provider status `incomplete`，B1/B3 预算为未验证猜测值；其余四域实测峰值 ≈6k 维持 8192）。

### 并行 slice（四个 subagent，全部验证通过）
- **packages/ai 旧件清理**：`profile-extract-signal.v1.ts`/`profile-extract.ts` 删除、surface/binding/types 三处清除、`deepagent.profile_build_workflow.v1` 改指 section 链（保留为可注册壳）、registry/active-versions/preview 测试修正；`rg "profile.extract.signal"` packages/ai 零命中；ai 测试 42 passed。
- **packages/db 新方法**：`getProfileBuildSectionStatusMap`（耐久行派生 partial map）、`markSectionExtractionRollupCompleted`（聚合 extract_profile_patch 步骤终态，role_profile 失败→failed 否则 succeeded，重放收敛）、`markRetentionCleanupSkipped`（不降级已 succeeded）、`cleanupSourceRetentionAfterMerge` 内 failed 域守卫（PROFILE_BUILD_RUN_NOT_READY，Architecture 06 §7 双保险第二道）；db 测试 44 passed。
- **promptVersion 默认值**：web client/eval CLI/merge-trace 脚本 "profile-extract-signal-v2"→"profile-extract-section-v1"。
- **Postman + Matrix**：`docs/logs/postman/version/202607041915-profile-build-b4-fixed-sections.json`（build 触发/轮询含 partial 条件分支/per-section toolcall 四用例，JSON parse ok，零密钥）；`docs/persona_memory_v10/ui/screen-to-contract-matrix.md` 建立 B4 行（stepViews 12 项绑定/completed_partial 文案/轮询白名单/emit toolcalls/sectionStatuses 标记为 B6 徽章数据源）。

### 浏览器验证脚本
- `apps/web/scripts/check-b4-section-build.ts`（Playwright）：注册临时用户 → import → 绑定 → build → Trace Console 断言五域行 + emit toolcalls → 第二个 build 运行中打开 Build 页断言五域实时时间线 → 停 worker 后注入 partial 终态 → 断言轮询终止 + "Build completed with gaps" 渲染。

## 2. 验收标准逐条（标准 → 命令 → 输出摘录）

### 静态
- `npx -y pnpm@9.15.4 typecheck` → **exit 0**；`pnpm lint` → **exit 0**；`git diff --check` → clean。
- 全仓 `pnpm test` → **Test Files 64 passed / Tests 505 passed**（B3 终态 485 → +20）。
- 生产文件 placeholder 扫描（service/handler/dev-worker/errors/merge/provider/contracts）→ 零命中；`rg "spikes/profile-build-agentic" apps/ packages/ --glob '!*.md'` → 零命中。
- `PROFILE_BUILD_RUNTIME` 默认 fixed 由测试断言（queue-runtime.test.ts "profile build runtime defaults to fixed until the B5 kill criterion passes"）。

### 单测（worker 14 用例 + db + contracts）
- 单域 schema 失败 → 域级重试一次（provider 调用计数 2）仍失败 → **failed_validation**、run 不失败（非核心域）✓；role_profile 失败 → 抛出（fail-fast，非核心域零调用）→ run failed 路径 ✓；决策表：审计表 8 分支断言全覆盖 ✓。
- emit noEvidence 无 noEvidenceReason → 契约拒绝 → failed_validation ✓；noEvidenceReason 含逐字原文 → `[REDACTED]` 后落 step outputSummary ✓；**model warnings 过同一红线扫描**（审查修复新增）✓；section echo 失配 → failed_validation、非枚举 echo 值不进持久化错误文本 ✓；provider 合法噪声（noEvidence:false 伴 signals / >300 字 reason）确定性归一化不误杀 ✓。
- 缓存布局：payload 首键 `messages`、末键 `sectionGuidance` 断言 ✓；预算 8192 + effort minimal（role_profile）从 config 读取断言 ✓。
- contracts：emit XOR 反向 4 条 + 信号级 targetRoleHint 必填 + section 自报拒绝 + dryrun 候选 targetRoleHint 反向 → **9 passed** ✓。

### 集成（真 Postgres 5433 + 真 Redis 6380，worker 套件 72 passed）
- **幂等（重放零 provider 调用）**：二次投递 `skippedReason: trace_already_finalized`、provider.callCount 保持 5、toolcalls 14 行（9 skeleton + 5 per-section emit）不增 ✓；skeleton toolcall 重投递不再降级回 queued（审查修复 + 断言 merge/save/retention/write_trace 保持 succeeded）✓。
- **重投递只重试失败域**：delivery1 topic 失败（callCount 6）→ delivery2 仅 topic 重打（callCount **1**、4 域 replayed）→ completed_no_delta ✓。
- **反向（retention 硬约束）**：非核心域末次失败 → run **completed_partial** + resultSummary.sectionStatuses 含 failed_validation + retention_cleanup 步骤 **skipped**{failed_sections_present} + `source_documents.lifecycle_status` 未 discarded、storage_uri 非空、canonical 文本未抹除 ✓。
- 五域全 noEvidence → 5 条 parsed trace（redacted_request.section 五域各一）+ 5 步骤 succeeded 含 noEvidenceReason + **零产品记忆行** ✓；多源 src{N} 限定 id 经 per-section 通道 verify 接受 ✓。

### 运行时（真 provider，锁定数据集 checksum 与 E2 一致：a220981e…c124e3）
- Provider preflight：`local:provider:check` → provider_http=200 / provider_status=completed。
- Worker 就绪日志：`{"profileBuildRuntime":"fixed","profileBuildSectionConcurrency":2,…}`（单 worker 进程，无队列分抢）。
- **基线报告 `eval/reports/202607042018-genshin-multisource-build`**（`pnpm eval -- build --dataset data/genshin-multisource --roles laoma,nefer --repeat 5 --provider real --tag fixedb2`，10 runs）：

| 指标 | 目标 | E2 基线 | **B4 fixed 基线** |
| --- | --- | --- | --- |
| buildTotalLossRate | <10% | 40% (4/10) | **0.0% (0/10)** |
| chatReadiness | >90% | 40% (4/10) | **100.0% (10/10)** |
| 五域 sectionCoverage | — | 部分 | **全部 100% (10/10)** |
| 接受观察总数 | — | 107 | **368**（per-section：role 96 / dialogue 36 / decision 73 / relationship 84 / topic 79） |
| cachedInputTokens | >0 | 0 | **2,276,725 / 3,625,446 输入 (62.8%)** |
| 验证拒绝率 | 参考 38.5% | 67/174 = 38.5% | **40/408 = 9.8%**（quote_mismatch 26 / context_role_only_counterpart 9 / numeric_frequency 5；message_outside_build_scope 26→**0**） |
| 指针修复观测 | 报告观测 | — | **8/860 evidence（pointerRepaired=true 权威路径实测生效）** |
| 墙钟 | ≤ 预算（eval 600s；对比现状 90–160s） | 70–160s | **241–366s/run**（五域扇出代价；均在 600s 内） |

  - `pnpm eval -- extraction-quality --report eval/reports/202607042018-genshin-multisource-build --label extraction-fixed-baseline` 输出已存档（95% recall gate 阈值表就绪：role 91.2 / dialogue 34.2 / decision 69.35 / relationship 79.8 / topic 75.05——B5 对比直接可用）。
  - 缓存经济性：跨 run 同源 build 命中最长 messages 前缀（单 run 最高 242,912/331,981 = 73%）；等效全价输入 ≈1.35M tokens ≈ E2 单调用的 1.9×，与 ADR-012 预测 1.8× 一致；ADR-012 未验证项（真实命中行为/未命中降级）已转为实测证据。
  - **completed_partial 真 provider 端到端证据（意外获得）**：预算校准前首 run `profile_build_run_d7742b81…` 因 relationship 超限三次投递均 failed_provider → run **completed_partial**、四域 extracted（29 接受/4 拒绝）、版本照常保存（persona_commit_46788d48…）、retention_cleanup **skipped**{failed_sections_present}、trace 含完整 sectionStatuses——比合成测试更强的 partial 链路证明。

### 浏览器（Playwright，`apps/web/output/playwright/b4-section-build/`）
- `trace-detail-sections.png`：Trace Console 五域步骤行全部可见 + `emit_profile_section_signals` toolcall 行可见（evidence.json `traceDetailSectionRows` 全 true、`traceDetailShowsEmitToolcalls: true`）。
- `build-page-sections-live.png`：Build 页运行中 Mission Control Timeline "12 total" 展开后五域行全部可见（`buildPageSectionRows` 全 true）+ 五域进度卡。
- `build-page-partial.png`：**轮询在 completed_partial 正确终止并渲染** "Build completed with gaps" 横幅 + RUN METADATA `status: completed_partial`（`partialBannerRendered: true`）。partial 终态系停 worker 后对真实 running run 的 DB 注入（fixed 通道无法按需单域失败；注入形状与 worker 末次尝试写入完全一致，方法已注释于脚本）。
- **运行时路径修复（CLAUDE.md 浏览器验证政策命中）**：首次浏览器验证暴露 Fastify **旧进程**（B3/B4 改动前启动）对 completed_partial 抛 ZodError → 400 API_VALIDATION_ERROR——"route exists in code but not in the running process" 的教科书案例；重启 API 后全部通过。**运维注意：B4 上线必须重启 api+worker 两个进程。**
- 负空间（Testing policy）：全流程无聊天输入框以外的自由文本输入（脚本经 API/表单驱动）。

### 运维前置
- 运行时证据前均断言单 worker 存活（`ps` 计数 = 1 对进程），规避多 worker 分抢队列已知坑。

## 3. 多 agent 对抗审查（3 视角 × 逐条反驳验证，14 agent）

确认 10 项（1 项被反驳排除）。**B4 新代码 5 项已当场修复 + 补测试**：
1. [major] emit 运行时契约严于模型面 JSON schema（noEvidence:false / >300 字 reason 被误杀）→ `canonicalizeEmitShape` 确定性归一化。
2. [major] model warnings 逐字入 trace_issues 绕过红线扫描 → `sanitizeEmitWarnings` 与 noEvidenceReason 同扫描。
3. [minor] echo 失配错误信息无界嵌入模型可控值 → 非枚举值以占位符持久化。
4. [minor] 失败 trace 误归属前次尝试响应 + stopReason 恒 "completed" → 响应仅随 validation 终因附带；stopReason 按终因记录。
5. [major] 重投递把已终态 skeleton toolcall 降级回 queued → skeleton 改 first-write-only（ON CONFLICT DO NOTHING + 回读）+ 集成断言。

**既有行为窗口问题 5 项（非 B4 引入，记录待办）**：多目标 run resume 丢后续 target（merge 服务 save-step 单行设计，当前产品单 target 无损）；no-delta resume 读 save 步骤未写字段可致 result_summary 摘要错写（窄崩溃窗口）；exhaustion 终态化 fire-and-forget（进程崩溃窗口留 running 僵尸 run，用户可另起 build）；stalled 重投递 seq 复用致 toolcall 行去重吞并（provider_traces 仍权威）；runWithConcurrency 快速拒绝后游离兄弟任务与重投递并发重复抽取（retryable_dependency 罕见路径，确定性 id 收敛上限为近重复观察）。

## 4. 设计决策记录
1. record→verify 顺序保持（providerTraceId 贯通；两调用间崩溃窗口以代码注释显式接受——代价对面是重放全域重计费）。
2. 聚合 rollup 步骤语义：role_profile 失败/缺席 → failed；非核心 failed_* 不降级 rollup（缺口经 per-section 行 + run completed_partial 可见）。
3. BullMQ lock/timeout 重估结论：enqueue 侧 attempts=3/指数退避不变；BullMQ 自动锁续期覆盖新墙钟；client 300s 传输上限保留（TEXT_TIMEOUT_MS 可调）——非 038 类权宜参数。
4. 基线 10 runs 由审查修复前的 worker 执行（修复仅放宽接受/修 trace 表面，快乐路径不变；所测损失率对最终代码为保守上界）；完整门（typecheck/test/lint）在最终代码上重跑通过。
5. `deepagent.profile_build_workflow.v1` 改指 section 链保留为可注册壳（零消费者，registry 门要求成员已注册即可）。

## 5. 未满足项
- 无阻塞项。B5 前置就绪：`extraction-fixed-baseline` 报告 + 95% recall gate 阈值 + per-section acceptedCount 已产出；fixed 通道熔断路径可用；`PROFILE_BUILD_RUNTIME` 开关就位（langchain 值 fail-fast 待 B5 实现）。
- 提示遗留（不阻塞验收）：§3 记录的 5 项既有窗口问题建议随 B5/B6 或独立小 slice 收敛；eval `assembleEvalReport.buildCompletion` 对 completed_partial 计入 attempted 但不入 completed/failed 桶（extraction-quality 指标不受影响，B5 对比时留意 summary.md 口径）。
