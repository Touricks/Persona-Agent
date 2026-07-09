# B3 验收报告 — 合同 + Registry + DB + 确定性指针修复 + Eval 指标底座

Date: 2026-07-04
Phase: B3（p3-profile-extraction-roadmap.md §4）
Result: **通过**。两个 runtime（fixed/langchain）所需的合同、注册表、DB 层、验证纯函数全部备齐；本阶段唯一活行为变更（确定性指针修复）已落权威路径并有正反测试；eval 新指标对 E2 历史报告自校准复现 40%/40%。一项执行序修正与若干设计决策记录于 §5。

---

## 1. 交付物清单（五路并行 + 主会话收口）

### T1 contracts + explainability 枚举链（b3-contracts-chain）
- `packages/contracts/src/profile-build.ts`：`completed_partial` 进 `profileBuildRunStatusSchema`；`profileBuildSectionStatusSchema`（extracted/empty_no_evidence/failed_provider/failed_validation）+ `profileBuildSectionStatusMapSchema`（**z.partialRecord**——z.record 强制穷尽 5 键，与 role_profile fail-fast 短路冲突，实测后改用）；`profileBuildSectionStepName(section)` → `extract_profile_patch:{section}` + 常量数组；explainability 步骤名 7→**12 项**单一真值源展开；`profileSectionExtractionEmitSchema`（signals XOR noEvidence + 必填 noEvidenceReason ≤300 + warnings ≤10，superRefine）；`profileSectionVerifyDryrunInputSchema`（candidates ≤30）/`ResultSchema`（item：candidateIndex/decision/rejectionReason?/remediationHint?/modelFixable?/pointerRepaired?）。
- `trace-console.ts` status 换共享枚举（消除漂移）；`gate-metadata.ts` 注册 emit 契约过 width gate。
- apps/web：ProfileBuildPage `copyByStatus`/chip 加 completed_partial（穷尽 Record 强制）；explainability 12 项；`shouldPollProfileBuildRun` 白名单式（queued/running）天然认 completed_partial 为终态——核实无需改代码。
- **发现并核实两处 no-op**：openapi.ts 不内嵌 run status 枚举（泛型 object）；trace-console-repository :940-951 是 worker_runs 枚举归一化，与 profile-build run status 无关。

### T2 验证纯函数模块（b3-verify-module）
- **`packages/db/src/profile-build-verification.ts`（新）**：verifyCandidateObservation/matchQuote/buildVerificationContext 等原样搬移（无 PoolClient 依赖）；`dryRunVerifyCandidates`（每次重建 context、零 DB）与权威 verify **共用同一函数体**（§0 立场 2）；`redactNoEvidenceReason`（≥8 字符连续原文子串 → `[REDACTED]`+计数，阈值对齐 Spike D 最短分桶）；中文频率词补丁（每天/每周/每月/每年/每次/总是/从不/一直/永远/绝不，ADR-015 §3）。
- **确定性指针修复**：仅当 messageId 解析为 0 命中时触发；quote 对全 build scope 跑 `matchQuote` **exact 分支**，恰好唯一命中 → 修复为 qualified id + `pointerRepaired: true`；多重命中/零命中/仅 normalized 命中/歧义裸 id（>1）→ 维持拒绝。修复后值喂 dedupe key 与确定性 evidence id（verifyCandidateSignals 重排为先 verify 后 dedupe 落实一致性）。
- 被拒观察返回 `rejectedPointerMeta: [{messageId, quoteLength, quoteHash(sha256 前 16 hex)}]`（脱敏，无原文）。
- 既有 fixture 修正 1 处（理由充分）：旧"越界拒绝"用例的 quote 在新语义下恰是唯一可修复命中——改为真不可定位短语保留原断言意图，另**新增**权威路径修复正测。

### T3 repository 方法 + 迁移（b3-repo-methods）
- 迁移 `0006_profile_build_completed_partial.sql`：runs.status CHECK 重建加 completed_partial（0000 基线同步，沿 0004/0005 惯例）；`db:migrate` 实跑 `1 applied` + 幂等重跑 `0 applied` + psql 约束核验通过。**解除 T1 标记的 B4 硬前置阻塞**。
- 新方法：`ensureSectionExtractionSteps`（幂等 create-if-absent 5 行，绝不 reset 已推进 section）；`recordProfileSectionExtractionResult`（单事务：section 化 provider trace + 步骤终态 + **append 键形** toolcall `profile-build:{runId}:{section}:{seq}:{toolName}` ON CONFLICT DO NOTHING）；`verifyProfileSectionCandidates`（复用共享核心 `persistVerifiedSignals`，不写聚合步骤）；`markVerifyCandidateSignalsSucceeded`（聚合步骤计数只从 DB 派生，重放安全）。
- `finalizeProfileBuildTrace` + `resolveFinalizeRunStatusUpgrade` 决策表（Architecture 05 §3 三分支）。
- **pointerRepaired 存储决策**：evidence_refs.source_span JSONB（零 schema/CHECK/消费者变更，SQL 可查询）优于扩展 quote_match_status 枚举（blast radius 大）；rejectedPointerMeta 落 observation_records.scope。

### T4 ai registry（b3-ai-registry）
- 三 surface：`profile.extract.messages.read.v1`（**登记不入 allowlist**，ADR-012 逃生门蓝图）/`profile.extract.verify.dryrun.v1`（policy_tool/**none**）/`profile.extract.section_signals.emit.v1`（policy_tool/trace_only）；callers=profile_build_workflow,admin，不触 workflow→chat leak 门。
- `prompt.profile.extract.section.v1`：system/task **section-agnostic**（缓存前缀布局约束落实，ADR-012 §3）；`profileSectionGuidance` 五域指引由 worker 追加在 user input 末尾（文件头注释明令）。
- `deepagent.profile_extraction_agent.v1` config：maxToolRounds 8、allowlist=[dryrun, emit]、runtime fixed、`sectionBudgets`（五域 8192；effort：role_profile/topic=minimal，dialogue/decision/relationship=low）。
- `reasoningEffort` 类型放宽（minimal|low|medium|high，默认行为不变）；`rejectionRemediationTable`（10 枚举 × definition/commonMisread/remediation/**modelFixable**——可修正 4：quote_mismatch/message_outside_build_scope/no_valid_evidence/unsupported_numeric_or_frequency_claim；不可修正 6：绑定/角色类硬规则，指引"换证据或放弃 pointer"防烧轮次）。
- **旧 prompt/surface 未删除**（见 §5 执行序修正）。

### T5 eval 指标底座（b3-eval-metrics）
- `evaluators/extraction-quality.ts`：buildTotalLossRate / chatReadiness / sectionCoverage / perSectionAcceptedCount + `evaluateRecallGate`（B5 kill criterion 的 95% 门）；纯本地报告分析零 provider。
- CLI：`pnpm eval -- extraction-quality --report <dir|json> [--baseline <…>] [--format table|json|both]`。
- **自校准**（内联 fixture + 磁盘 live 双路径）：从 E2 报告逐 run 重算——buildTotalLossRate=**40%**(4/10)、chatReadiness=**40%**(4/10)、perSectionAcceptedCount={role_profile:25, dialogue_style:13, decision_action:22, relationship_memory:25, topic_memory:22}（合计 107=报告 acceptedCount）✓。
- 报告标签 `extraction-fixed-baseline`/`extraction-agentic`（不占用评测模块 E3/E4 编号）。

### 主会话收口
- 跨包 completed_partial 语义缺口修补（T1 盘出的非 owner 清单全部清零）：TraceConsoleWorkspaceView 成功态分组、check-llm-merge-trace 脚本终态集与轮询、eval dedup-check/pipeline-driver 终态集 + parseBuildStatus 联合。
- Postman：`docs/logs/postman/version/202607041830-profile-build-b3-contracts.json`（trace 读取断言拓宽后状态词表 + per-section 步骤名合法性；断言已对真实 API 响应形状校验：`run.resultSummary` object、`steps[].stepName` 存在）。

## 2. 验收标准逐条（标准 → 命令 → 输出摘录）

- **静态**：`npx -y pnpm@9.15.4 typecheck` → exit 0（completed_partial 穷尽 Record 全链传导）；registry gates（一 tool 一 active 条目、必需 surface、closed-schema 白名单）→ packages/ai vitest 42 passed。
- **单测（指针修复红线）**：唯一 exact 命中仅 messageId 错 → 修复+pointerRepaired ✓；**反向：多重命中（跨源同引文）→ 维持拒绝** ✓；**反向：仅 normalized 命中 → 不修复** ✓；跨源重复裸 id 经 src{N} 各自解析 ✓；dry-run/权威 parity（同 fixtures 逐条一致）✓；redaction 守卫正反 ✓；中文频率词正反 ✓（profile-build-verification.test.ts 14 用例 + repository 子集 41 passed）。
- **单测（契约）**：emit XOR 4 条反向（signals+noEvidence 同给拒/无 reason 拒/超界 warnings 拒）✓；section status map 正反（partialRecord 拒非法键值）✓；12 项步骤名 ✓（contracts vitest 9 passed）。
- **表驱动反向（registry）**：verify.dryrun dbWritePermission=none ✓；三 surface 不可见于 persona_chat（五 read-tool 集合断言不变）✓；messages.read 不在 config allowlist ✓。
- **集成（真 Postgres 5433）**：packages/db vitest 全量 → **13 files / 98 tests passed**（原 86 + 新 12）；关键断言：0006 后 completed_partial 可写入（CHECK 通过）；ensure 幂等（二次调用仍 5 行）；record 重放（toolcall 同键 DO NOTHING 不增行）；section verify 不写聚合步骤；**rejectedPointerMeta 落 scope 且 JSON 全文不含原文 quote、quoteHash 匹配 `^[0-9a-f]{16}$`**；finalize 决策表三分支；既有验证红线用例（quote_mismatch/context_role_only_counterpart/去重）全部原样通过。
- **eval 自校准**：`pnpm --filter @persona-memory/eval-harness test` → 17 passed；CLI 实跑输出 `buildTotalLossRate: 40.0% (4/10)`、`chatReadiness: 40.0% (4/10)`、per-section {25,13,22,25,22}。
- **回归尾栏（联合终态）**：typecheck exit 0；lint exit 0；`git diff --check` clean；全仓 `pnpm test` 见 §4；placeholder 扫描各 agent 新增生产文件零命中（eval 测试文件 2 处 pre-existing 边界 fake 已说明）；模块 README（contracts/db/ai/eval-harness/web）已更新。

## 3. E2 被拒候选重放的口径说明

p3 原验收"对 E2 历史被拒候选重放 → 回收数字"因 B1 发现的数据事实不可行（被拒行无指针 + completed run 正文被 retention 占位）。等价证据链：Spike D 上界测量（99.1% 唯一命中，B1 报告 §2.5）+ 本阶段权威路径修复正反集成测试 + **rejectedPointerMeta 从本阶段起持久化**（未来可离线重放）。真实"回抄失真"修复率待 B4 基线报告以 `pointerRepaired` 计数直接观测。

## 4. 全量测试联合终态

`npx -y pnpm@9.15.4 test`（root，B3 全部改动落定后）→ **Test Files 64 passed / Tests 485 passed (485)**。

联合首跑曾 1 failed：`apps/web/src/profile/profile-build-trace-proxy.test.ts:35` 断言 stepViews 7 项——T1 枚举链更新（7→12）漏改的一个消费点测试，属同一目标语义变化；主会话更新为 12 后单测与全量均绿（既有断言修改累计 4 处，均已逐条记录理由）。

## 5. 执行序修正与决策记录

1. **旧 prompt 删除 B3→B4**（已改 p3 §4）：旧抽取服务运行时仍 `resolveActivePrompt("profile.extract.signal.v1")`，B3 删除会打断现行 build 链；新旧 surface/prompt 并存至 B4 服务退役。
2. dry-run 契约命名以 ai 侧 runtimeParserRef 为准统一为 `profileSectionVerifyDryrun*`（candidateIndex/modelFixable 字段对齐）——跨 agent 命名协调记录。
3. z.partialRecord（T1）、pointerRepaired 存 source_span（T3）、redaction ≥8 字符阈值（T2）、messages.read 登记不入 allowlist（T4）四项设计决策及理由见 §1 对应条目。
4. provider trace 保持 append-only 非幂等（重放已 succeeded section 时 worker 跳过、不重入）——与 §0 立场 6 一致。

## 6. 未满足项

- 无阻塞项。B4 开工前置全部就绪：迁移已应用、per-section 方法与合同可消费、prompt/config/guidance 已注册、指针修复在权威路径生效。
