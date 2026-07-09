# B6 验收报告 — merge 节奏档位 + relationship v2 + UI/观测收口（默认切换项已按 ADR-016 取消）

Date: 2026-07-04
Phase: B6（p3-profile-extraction-roadmap.md §7；B5 kill criterion 否决默认切换后按 §8 预设执行其余全部内容）
Result: **通过**（两项 provider-backed 收尾项曾因账户欠费延后，已于 2026-07-05 充值后补齐：drift POST 对比见附录 A，最终 UX 测试见 `UX-test-account-20260705.md`）。B6a：relationshipMemorySchema v2 原子 slice（契约 + 全部读写者一次改齐 + 迁移 0007 清库）与四档位确定性夹紧全部落地，真 provider 端到端验证（欠费前 2 个完整 run + 全流程浏览器 run 产出真实 v2 文档）；B6b：Trace Console agent-run 字段/折叠、Preview 三态徽章、Postman、全流程中文 Playwright、文档收口全部完成。全仓 **545 测试通过**、typecheck/lint/diff-check 全绿。

---

## 1. 交付物清单

### B6a — relationship v2 原子 slice + 四档位（三个执行单元并行）
- **契约（主会话）**：`relationshipMemorySchema` v2 = `{counterpartRoleId, currentSummary, entries[].min(1)}`；`relationshipMemoryEntrySchema` = `{entryId, importOrdinal, sourceDocumentIds[], summary, knownFacts/interactionPatterns/relationshipBoundaries}`；`personaDocumentVersion` 上提入 contracts 并 bump `"persona-document.v11"`；`RelationshipMemoryEntry` 类型导出。**迁移 `0007_persona_document_v2_relationship_entries.sql`**：清空 persona 版本态（documents 71 行 + blocks/commits/heads/head-move audits；strict 契约拒 v10 行 + §0.8 不做垫片）——实跑 `1 applied`、清空核验 0/0/0/0、幂等重跑 `0 applied`。
- **merge 核心（b6a-merge-core）**：新纯函数模块 `apps/worker/src/profile-merge-sections.ts`（RAG 接缝）——`renderSectionForMerge`（topic 全量 topicKey 索引 + 命中条目全文；relationship 渲染 scope 命中 counterpart 的 currentSummary + 最新 N=3 entries；其余三域全量）与 `applySectionDecisions`/`finalizeRelationshipEntries` 纯函数对 + `mergePolicyCaps`（不引入有状态 store，document 唯一真值）。四档位确定性后校验：
  - relationship 文件式：add 进本 build pending entry（entryId = hash(runId+counterpart) 确定性派生、importOrdinal = 前文档 max+1 纯函数、≥1 add 落地才建 entry）；只读动作可指旧 entry item（findDocumentItem 扫全 entries）；**可写动作指旧 entry item 一律确定性降级**（旧 entry 永不改写）；entry.summary 确定性拼接（两 runtime 结构一致）；currentSummary 确定性派生 + 模型 sectionSummary 可选覆写（changed-section guard 保留）。
  - dialogue_style/decision_action：merge_into **丢弃 revisedSummary 只吸收 examples**（文本级去重）；conflict_replace 受 per-build 上限 3、超限降级 conflict_keep_existing（按 observationRecordId 先到先得 + warning）。
  - role_profile：merge_into/conflict_replace 修订上限 5、超限降级同上。topic_memory 追加式不变。
  - 确定性文本级去重（normalize 同文 skip——切片渲染 duplicate 判定丢失的兜底）。
  - `mergePolicyVersion` → `deterministic-profile-merge.phase6.v1`、`llm-profile-merge.phase6.v1`（trace 不混版本）。
  - `prompt.profile.merge.patch.v2`（档位软指引）注册并切为默认 binding（AI_PROMPT_OVERRIDES 可回 v1）；mergeSubsectionSections 路由表与 deterministic_fallback 底座未动（既有 fallback 断言未修改，仅版本字面量与 v2 夹具随迁）。
- **消费者改齐（b6a-consumers）**：db `formatProfileBlock` relationship 块 save 时渲染 currentSummary + 最新 3 entries（新近优先，保留 `[ProfileBlock]`/`section:`/`{target} -> {counterpart}` 方向行——chat 读预渲染 blocks 零改动）；preview repository 对 entries 内层 facts/patterns 剥 examples/sourceSummary（Preview 不含原始文档）；web Preview 关系卡按 entries 分层（段序 chip + sourceDocumentIds 明细 chips + entry summary，新近优先）；api/db/web/eval 全部 v1 夹具改 v2、version 字面量改引 contracts 常量。
- **drift 提取器（主会话）**：v1/v2 双形状兼容 + relationship 域按 entry 键控（单列口径——文件式追加天然计入 content drift，不误读为档位退化）。

### B6b — 观测与收口
- **Trace Console（b6b-trace-ui）**：五域步骤行渲染 agentRunSummary（strategy chip/rounds/stopReason/sectionStatus/fallbackReason 警示色 + redaction 计数）；per-section toolcall 按 section 折叠分组（键形解析 + outputSummary.section 兜底、按 seq 序）；Build 页时间线同步；纯函数 selector 带单测（32 项新测试）。
- **Preview 三态徽章（b6b-preview-badges）**：profile-preview 响应增量可选字段 `sectionStatuses`/`noEvidenceReasons`（经 activeCommit.lastProfileBuildRunId 读模型联接，一次请求）；五域徽章 有内容/无证据(tooltip=noEvidenceReason)/抽取失败/未构建，SSR 稳定；contracts/db/api/web 四层测试。
- **Postman**：`docs/logs/postman/version/202607042240-profile-build-b6-closeout.json`（B4 版全集 + agentRunSummary 字段断言 + persona-chat 会话/发消息(messageText)/response-status fail-soft envelope 用例，零密钥）。
- **Playwright 全流程中文场景**：`apps/web/scripts/check-b6-full-flow.ts`。
- **文档收口**：Architecture 05 §13 gates 执行留证表（B4/B5/B6 逐门证据指针）+ B6a gate 增补；Screen-to-Contract Matrix B6b 行；contracts/db/worker/web/deepagent-runtime/ai README；roadmap 状态行。
- **worker preflight**：TEXT_* gate 本就覆盖 build provider 构造；langchain 选择时模型探针已在 B5 接入（默认 fixed 下不触发）；`LANGCHAIN_TRACING_V2` 断言沿用。
- **Chat Memory used 打通**：relationship 块为 save 时预渲染（currentSummary + 最新 entries），chat 消费路径零改动即读到新块结构（浏览器 run 中 Memory used 面板正常显示）。

## 2. 验收标准逐条（标准 → 命令 → 输出摘录）

### 静态/联合门
- `pnpm typecheck` exit 0；**全仓 `pnpm test` 65 files / 545 tests passed**（B3 时代 485 → B4/B5/B6 累计 +60）；`pnpm lint` exit 0；`git diff --check` clean；新增生产文件 placeholder 扫描零命中。

### 单测（roadmap §7 逐条）
- relationship 可写动作指旧 entry → 降级断言（旧 entry 永不改写）✓；entryId/importOrdinal 重放同 hash（llm replay documentCandidateHash 相等 + 二次 build importOrdinal=2）✓；≥1 add 才建 entry（duplicate-only build 对 relationship 保持 no_delta）✓；dialogue/decision merge_into 丢 revisedSummary 只吸收 examples（原 L108 覆写断言按新目标语义更新，理由已记）✓；**修订上限：K+1 条修订 → 恰 K 生效、超限 conflict_replace 降级 conflict_keep_existing、被降级条按 observationRecordId 序可预测 + warning** ✓；文本级去重（normalize 同文 skip）✓；merge 档位不影响 deterministic_fallback（provider-failure/schema-rejection 两测试断言未动）✓（worker merge 套件 11→17 tests）。
- v1 存量文档处理：采用 roadmap 授权的清库路径（迁移 0007），"迁移后可正常 parse" 由清库 + v11 全新写入满足；旧 v1 行的 strict 拒绝由三处咽喉读径类型链保证。

### 集成反向（真 Postgres）
- **carry-forward 字节级断言**：同 workspace 两次 build，第二次 topic_memory 末次失败 → run completed_partial 且新 head 文档的 topic 域与上一版本 JSON 字节级一致（queue-runtime 集成测试）✓。
- retention/幂等/langchain 反向全套沿 B4/B5 断言继续通过（worker 87 tests）。

### 运行时（真 provider，默认配置 PROFILE_BUILD_RUNTIME=fixed）
- 迁移后重启 api+worker（就绪日志 fixed/并发 2）。
- **B6a 代码全链真 provider 证据**：b6a1 集 laoma-1/-2 两 run 完整 completed（351s/216s，v2 merge + phase6 档位）；浏览器全流程 run `profile_build_run_*`（下）落库文档实测 v2 形状——entries[{entryId 确定性 hash, importOrdinal:1, sourceDocumentIds 明细, summary:"本次构建新增 0 条事实、1 条互动模式、0 条边界。"}] + currentSummary 为模型 sectionSummary 覆写版（两层语义并存证明）。
- 故障演练（capability fallback 成对证据）：真 provider 强制探针失败不可注入，等价证据 = 单测/集成的 probe-失败→fixed 降级（fallbackReason 入 agentRunSummary）+ B5 运行时 50/50 无 fallback 反向面；默认 fixed 下探针路径不参与主链。

### 浏览器（Playwright `apps/web/output/playwright/b6-full-flow/`，服务重启后）
- `01-build-live-sections.png`：Build 页运行中五域行全部可见（evidence.json buildPageSectionRows 全 true）。
- run 终态 completed，resultSummary.sectionStatuses **五域全 extracted**（v2 关系域含真实 entry）。
- `02-preview-badges.png`：五域徽章全部"有内容"、五域中文摘要接地、Relationship Memory 1 set recorded（分层明细在折叠面板内，UI 单测已断言 entries 布局；展开态截图归入最终 UX 测试）。
- `03-chat-reply.png`：**Reply status = answered**、Memory used 显示 Role & Identity + Dialogue Style、回复文本逐句可溯源到语料（"先定结论再补充理由/双周会议/留 buffer/先安抚情绪再用数据/先小实验/让你先出方案"）——零拒答零舞台腔，与 referenceImage/ui-example.png 病灶形成直接对照。
- **负空间（Testing policy）**：全流程可见自由文本输入仅 chat 消息框 + 联系人搜索过滤器（evidence.json freeTextFindings），无越界数据录入输入。
- 运维核对：单 worker 进程；chat 轮询脚本字段名修正一处（messageText）。

### drift 归因（§5 待补项）
- PRE 集已产出：`eval/reports/202607042315-b6a-drift-pre`（fixedb2 10 runs，n-gram 口径，laoma relationship structure 0.7013 显著低于其他四域 0.89-0.99——正是 v1 扁平聚合的跨 run 不稳定性画像）。
- POST 集因 provider 欠费仅 2/6 runs 完成（`202607042330-b6a-drift-post-partial`，1 pair 无统计意义，不作结论引用）。

## 3. 设计决策记录
1. 存量 v1 处理选清库而非数据变换（roadmap 双选项之一）：变换需从 commit manifest 反导 entry 归属，复杂且 pre-launch 无守护价值；chat 旧 session 的 head 引用经 FK SET NULL 清空，персona 经 Build 重建。
2. 档位上限常量（role 5 / dialogue 3 / decision 3）进 `mergePolicyCaps` 导出配置（对应论文 ±5/±3 精神），只计实际应用成功的修订。
3. merge prompt 档位版本切 v2 为默认 binding（软指引与硬夹紧同向），AI_PROMPT_OVERRIDES 保留回滚。
4. 每 build 一个 relationship entry（用户已确认粒度）；乱序导入时间重排明确 out of scope（§10）。

## 4. 对抗审查遗留项状态（B4 §3 记录的 5 项既有窗口问题）
本阶段未扩大：多目标 resume 丢失/无 no-delta resume 摘要错写/exhaustion 崩溃窗口/stalled seq 复用/并发游离兄弟任务 —— 维持 backlog（建议独立小 slice），B6 变更未触碰相关路径。

## 5. 未满足项 → 已补齐（2026-07-05）
1. ~~drift 归因 POST 集补跑~~ **已完成**：充值后按降本决策以 `--repeat 2` 补跑（4/4 completed，`eval/reports/202607050043-genshin-multisource-build`），对比见附录 A（含样本量与口径边界声明）。
2. ~~最终 UX 行为测试~~ **已完成**：测试账号 f36meng@gmail.com 实测，报告 `report/UX-test-account-20260705.md`（三轮 answered、参考截图两病灶消失、Memory used 三域）。
3. 欠费期间的失败 run（b6a1 4 条 + UX 首次 run 1 条）保留 WORKER_RETRYABLE_PROVIDER + 403 原文于 result_summary，作故障分类留证。


---

## 附录 A（2026-07-05 补跑）：drift 归因对比（merge 档位前后）

Provider 充值恢复后按降本决策以 `--repeat 2` 补跑 POST 集（4 runs 全 completed，`eval/reports/202607050043-genshin-multisource-build`）；drift 分析：PRE=`202607042315-b6a-drift-pre`（fixedb2，10 runs / 每角色 10 对）、POST=`202607050050-b6a-drift-post`（b6a2，4 runs / 每角色 1 对）。方法均为 `local-char-ngram-jaccard.v1`（该方法自带"content 判定不可引用"告警，以下仅作方向性观察）。

| 域 | PRE structure | POST structure | 观察 |
| --- | --- | --- | --- |
| role_profile | 0.8207 | 0.9449 | 样本量差异大（20 对 vs 2 对），不下结论 |
| dialogue_style | 0.9925 | 1.0 | 两侧均高——块键含 run 派生 id，跨 run 键匹配天然接近全新，属口径特性 |
| decision_action | 0.9700 | 1.0 | 同上 |
| **relationship_memory（单列）** | 0.8017 | 0.8889 | **符合设计**：v2 文件式每 build 追加新 entry（新键），跨 run 结构"变化"是追加语义的直接体现，不得解读为档位退化（本报告 §1 drift 单列口径的存在理由） |
| topic_memory | 0.8840 | 1.0 | 样本量不足，不下结论 |

结论边界：POST 样本每角色仅 1 对（降本决策的已接受代价），n-gram 口径下不足以支撑量化结论；**本附录记录口径与数据指针，正式量化对比留待 embedding 口径 + 更大样本**（复核触发同 ADR-016 条件）。核心目的（relationship 单列防误读）已达成。
