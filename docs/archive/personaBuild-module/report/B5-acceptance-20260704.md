# B5 验收报告 — agentic extraction runtime + 对比报告 + kill criterion

Date: 2026-07-04
Phase: B5（p3-profile-extraction-roadmap.md §6）
Result: **通过（含 kill criterion 显式判定：否决默认切换）**。agentic 循环端到端存在且躲在 `PROFILE_BUILD_RUNTIME`（默认仍 fixed）后面；dry-run 反馈在环工作（真 provider 下平均 2.76 轮收敛，拒绝率 9.8%→2.9%）；中文 fixtures 通过；`extraction-agentic` 报告对 `extraction-fixed-baseline` 三维验收 **2/3 维不达标（覆盖 recall gate FAIL、成本 2.87× FAIL、拒绝率 PASS）→ 按预设纪律走 kill criterion：ADR-016 否决默认切换，fixed 保持默认，B6 去掉切换项照常执行**。

---

## 1. 交付物清单

- **`packages/deepagent-runtime/src/profile-build/`（平行实现，chat 零触碰）**：
  - `types.ts`：`ProfileSectionAgentRunSummary {strategy, section, rounds, stopReason: completed|empty|max_rounds|fallback, fallbackReason?}`、`ProfileBuildAgentToolCall`（loop 级 toolKind extract_read/extract_verify/extract_emit/workflow_control/unknown）、**worker 注入的 `ProfileSectionDryRunVerifier`**（包不依赖 @persona-memory/db，延续 PersonaChatProfileReadToolReader 注入模式）、逐轮累计 tokenUsage、typed `ProfileBuildCapabilityProbeError`（触发 per-section fixed 降级）/`ProfileBuildAgentProviderError`（携带部分 trace 行 + 用量，映射 failed_provider）。
  - `trace-buffer.ts`：append 自动编 seq / drain（与 chat buffer 的差异点：seq 进行持久化 append 键）。
  - `tools.ts`：从 `deepagent.profile_extraction_agent.v1` toolAllowlist 构造两工具——dry-run（echo section 校验剥离、候选 ≤30、注入 verifier、输出 accept/reject + rejectionReason + **remediationHint + modelFixable**、拒绝原因直方图入 trace、零 backend id）与 emit（共享 `parseProfileSectionExtractionEmit`）；surface 门：caller 含 profile_build_workflow、拒 workflow_control、runtime 仅 policy/read。
  - `agent.ts`：有界循环（复制 chat agent.ts 结构不复制代码；`normalizeToolCalls` 等纯函数抽 `langchain/shared.ts` 双循环共享）；maxToolRounds=8、非终轮 4096、终轮 tool_choice 强制 `emit_profile_section_signals` + per-section 预算；**顺序执行工具调用**（禁并行，trace 顺序确定）；dry-run 拒绝以 ToolMessage 回喂（"被拒 ≠ 放弃事实，按 remediationHint 修正"）；无效调用累计 >2 → failed_validation；逐轮累计 provider 用量。
  - `__fixtures__/profile-build-agent-fixtures.ts`：合成中文语料（五域各一 + 空证据 reason + 错指针→修正指针对）。
  - 失败 → sectionStatus 映射：provider 传输 → failed_provider；未知工具/zod 拒绝累计>2/终轮无合法 emit → failed_validation；emit 非空 → extracted；emit noEvidence → empty_no_evidence；**能力探针失败 → 该 section 降级 fixed 单调用（summary 记 strategy:"fixed", fallbackReason:"capability_probe_failed"）**。
- **共享合同函数（parity by construction）**：`parseProfileSectionExtractionEmit`/`canonicalizeProfileSectionEmitShape` 上提至 `packages/contracts/profile-build.ts`——fixed 与 agentic 两 runtime 共用同一 emit 接受语义（B4 的归一化红线原样生效）。
- **worker 接入**：`profile-section-extraction-service.ts` langchain 分支复用 B4 骨架（replay/幂等/verify 提前化/redaction 全共享）；verifier 由 worker 从 `dryRunVerifyCandidates`（db 纯函数）+ `rejectionRemediationTable`（ai registry）构造，**注入消息集恒为全量 run 消息**；agent trace 行 seq 每投递步长 100 防跨投递碰撞；dev-worker langchain 时复用已建 `ArkResponsesChatModel` 实例。
- **registry 对称门**：`findAgentLoopWorkflowLeaks`（**config-scoped 而非 caller-scoped**——workflow_control surface 合法列 profile_build_workflow caller 因确定性 handler 调用；只有 agent 循环 allowlist 不得包含）进 `validateProviderSurfaceRegistry` + registry 测试。
- ADR-016（kill criterion 判定记录）；README（worker/deepagent-runtime）更新。

## 2. 验收标准逐条（标准 → 命令 → 输出摘录）

### 静态反向
- 循环工具集恰为 allowlist 白名单、零写库工具名：deepagent-runtime 测试 "loop tool set equals the config allowlist and contains zero write tools" ✓；registry 门 + "keeps every deepagent loop allowlist free of workflow-control surfaces" ✓（ai 43 tests passed）。
- `PROFILE_BUILD_RUNTIME` 默认 fixed 由测试断言（queue-runtime.test.ts）✓。
- `rg "deepagents" packages/ apps/ --glob '!*test*' --glob '!*.md'` → **零命中**（ADR-011 门禁覆盖新目录）✓。

### 单测（deepagent-runtime 11 + worker 19）
- 永不 emit 的 fake model → maxRounds 强制停 + `stopReason='max_rounds'` 落 trace + 终轮 `tool_choice` 被强制断言 ✓。
- dry-run/权威 parity（循环端断言）：worker 注入 verifier 的逐条判定与 `verifyCandidateObservation` 一致，含**指针修复候选经 dry-run 返回 accept + pointerRepaired**、拒绝行带 remediationHint/modelFixable ✓。
- 中文 fixtures：五域 emit 全过；空证据域（emit noEvidence → stopReason "empty"）✓；**dry-run 修正路径**（首轮候选 src1:m99 错指针 → 反馈 → 二轮修正 src1:m3 被接受）✓。
- capability probe 失败 → typed 错误 → worker 降级 fixed 完成（agentRunSummary {strategy:"fixed", fallbackReason:"capability_probe_failed"}）✓；传输失败 → failed_provider、非核心域不失败 run ✓；section echo 失配拒绝 ✓；zod 拒绝累计上限 ✓。

### 集成反向（真 Postgres，fake model）
- fake model 发出 `save_persona_version` ×3 → **trace rejected 行（agentToolKind=workflow_control）+ 全流程 persona 相关表行数为零**（DB 后果断言）→ failed_validation ✓。
- **dry-run 拒绝反馈回喂闭环（结构性证明）**：脚本化首轮 quote_mismatch 拒绝（dryrun 行 rejectedCount 1）→ 二轮修正过 dry-run（rejectedCount 0）→ 三轮 emit 被**权威 verify 接受**（observation_records validated=1）；section step agentRunSummary {strategy:"langchain", rounds:3, stopReason:"completed"} ✓。
- 幂等：handler langchain 全链完成后重投递 → `trace_already_finalized` skip、**模型 invoke 计数零增量** ✓。

### 运行时（真 provider，显式 `PROFILE_BUILD_RUNTIME=langchain`）
- worker 就绪日志 `profileBuildRuntime:"langchain"`；单 worker 进程。
- `extraction-agentic` 报告：`eval/reports/202607042207-genshin-multisource-build`（tag agentic1，10 runs，checksum 与基线/E2 一致）。
- **每条 trace 断言（SQL，50 个 section steps）**：`strategy='langchain'` **50/50**、`fallbackReason IS NULL` **50/50**（防 fallback 静默成为主路径）；平均 2.76 轮 / 最大 5 轮（≤8）。
- 三维对比（对 `extraction-fixed-baseline` = eval/reports/202607042018）：

| 维度 | fixed 基线 | agentic | 门槛 | 判定 |
| --- | --- | --- | --- | --- |
| 覆盖（per-section 95% recall gate，数据集聚合口径） | 368（96/36/73/84/79） | 399（92/69/86/77/75） | 每域 ≥95% 基线 | **FAIL**：relationship 77<79.8、topic 75<75.05；role/dialogue/decision 过（dialogue +92%、decision +18%） |
| 验证拒绝率 | 9.8% (40/408) | **2.9% (12/411)** | 不劣于基线 | PASS |
| 每 build token 成本 | 391.7k | **1,122k（2.87×）** | ≤2× 基线（783k） | **FAIL**（输入 10.86M/缓存 6.27M=57.7%；循环逐轮重复注入 payload 是结构性成本） |

- 稀疏域单列观察（roadmap 要求）：dialogue_style/decision_action/relationship_memory 的 sectionCoverage 两 runtime 均 10/10；差异在密度（acceptedCount）而非有无。
- 墙钟：agentic 251–442s vs fixed 241–366s（全部在 eval 600s 预算内）；无 429（与 Spike C 一致）。
- 附带观察：两 runtime 均 buildTotalLossRate 0%、chatReadiness 100%（extraction-quality 输出存档 tmp/extraction-quality-agentic1.txt）。

### kill criterion 显式判定
- **三维 2/3 不达标 → 否决循环默认化、fixed 保持默认**（`ADR-016-agentic-extraction-kill-criterion-verdict.md`，复刻 ADR-011 纪律：不做钓鱼式重跑）；agentic 保留在 env 开关后作为已验证实验通道；复核触发条件三条已写入 ADR。
- 后果：B6 取消"默认切 langchain"项，其余（B6a merge 档位 + relationship v2、B6b Trace/Preview/Postman/Playwright/文档收口）照常执行。

### 回归尾栏
- `pnpm typecheck` exit 0；`pnpm test` **65 files / 525 tests passed**；`pnpm lint` exit 0；`git diff --check` clean；新增生产文件 placeholder 扫描零命中；README（worker/deepagent-runtime）已更新；数据集锁未触碰（fixtures 为包内合成语料，未进 `data/`，manifest 无需重生成）。

## 3. 设计决策记录
1. emit 接受语义单函数化进 contracts（两 runtime parity by construction，替代"两套解析钉 parity 测试"的更强形态）。
2. 对称 registry 门做成 config-scoped 通用门（所有带 toolAllowlist 的 deepagent config 均被检查），caller-scoped 克隆会误报确定性 handler 的合法 workflow_control 调用。
3. agent 循环 mid-loop 传输错误不做 per-section fixed 降级（只有 probe 失败降级）——传输错误由 BullMQ 重投递语义处理，与 fixed 通道同一审计表；避免"降级静默替代主路径"。
4. agent toolcall 的 DB toolKind 统一 "extract"，loop 级 kind 存 outputSummary.agentToolKind（不扩 workflowToolKindSchema 枚举，避免连锁 openapi/api.test）。

## 4. 未满足项
- 无阻塞项。kill criterion 属预设分支而非缺陷：路线图 §8 "B5 被否决时仍执行 B6，仅去掉切换项"。
- 记录在案：relationship_memory 覆盖差（91.7%）方差 vs 系统性未定（n=10，ADR-016 未验证项）；agentic 的 dialogue/decision 覆盖增益（+92%/+18%）作为 future 复核触发条件之一。
